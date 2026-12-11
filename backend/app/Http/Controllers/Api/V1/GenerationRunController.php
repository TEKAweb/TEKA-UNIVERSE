<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\InteractsWithPagination;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreGenerationRequest;
use App\Http\Resources\GenerationRunResource;
use App\Http\Resources\ProjectResource;
use App\Jobs\ProcessGeneration;
use App\Models\GenerationRun;
use App\Services\Credits\CreditLedger;
use App\Services\Projects\ProjectService;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class GenerationRunController extends Controller
{
    use InteractsWithPagination;

    public function __construct(
        private readonly CreditLedger $credits,
        private readonly ProjectService $projects,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $items = GenerationRun::query()
            ->where('user_id', $request->user()->id)
            ->orderByDesc('id') // ULID ids sort by creation time
            ->paginate($this->perPage($request, 20));

        return response()->json([
            'data' => GenerationRunResource::collection($items->items())->resolve(),
            'meta' => $this->paginationMeta($items),
        ]);
    }

    public function store(StoreGenerationRequest $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validated();

        $cost = (int) config("teka.credits.costs.{$data['mode']}", 25);

        // Charge before creating the run: CreditLedger throws
        // InsufficientCreditsException (rendered as 402) when the balance
        // is short, so no orphan run can exist for an unpaid generation.
        $this->credits->charge($user, $cost, 'generation_charge', 'generation_run', null);

        $run = null;

        try {
            $run = GenerationRun::create([
                'user_id' => $user->id,
                'mode' => $data['mode'],
                'prompt' => $data['prompt'],
                'style_direction' => $data['style_direction'] ?? null,
                'language' => $data['language'] ?? 'en',
                'status' => 'queued',
                'credits_spent' => $cost,
            ]);

            ProcessGeneration::dispatch($run);
        } catch (\Throwable $exception) {
            // Queueing failed after the charge: refund and mark the run
            // failed, then surface the original error.
            $this->credits->refund($user, $cost, 'generation_refund', 'generation_run', $run?->id);

            if ($run !== null) {
                $run->forceFill([
                    'status' => 'failed',
                    'error' => 'Generation could not be queued. Please try again.',
                    'finished_at' => now(),
                ])->save();
            }

            throw $exception;
        }

        Audit::log('generation.created', $run);

        return response()->json(new GenerationRunResource($run), 201);
    }

    public function show(GenerationRun $generationRun): JsonResponse
    {
        $this->authorize('view', $generationRun);

        $generationRun->loadMissing('events');

        return response()->json(new GenerationRunResource($generationRun));
    }

    public function cancel(Request $request, GenerationRun $generationRun): JsonResponse
    {
        $this->authorize('cancel', $generationRun);

        if (! in_array($generationRun->status, ['queued', 'running'], true)) {
            return response()->json([
                'message' => 'Only queued or running generations can be canceled.',
            ], 422);
        }

        $generationRun->forceFill([
            'status' => 'canceled',
            'finished_at' => now(),
        ])->save();

        $this->credits->refund(
            $request->user(),
            (int) $generationRun->credits_spent,
            'generation_refund',
            'generation_run',
            $generationRun->id,
        );

        $generationRun->addEvent('cancel', 'Canceled by user', 'warning');

        return response()->json(new GenerationRunResource($generationRun->fresh()));
    }

    public function accept(Request $request, GenerationRun $generationRun): JsonResponse
    {
        $this->authorize('accept', $generationRun);

        if ($generationRun->status !== 'succeeded') {
            return response()->json([
                'message' => 'Only succeeded generations can be accepted into a project.',
            ], 422);
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:80'],
            'category' => ['nullable', 'string', 'in:website,landing,portfolio,shop,dashboard,blog,other'],
        ]);

        // ProjectService::create enforces the plan quota; a
        // QuotaExceededException renders as 422 code "quota_exceeded" via
        // bootstrap/app.php without consuming the succeeded run.
        $project = $this->projects->create($request->user(), [
            'name' => $data['name'],
            'category' => $data['category'] ?? 'website',
            'manifest' => $generationRun->result_manifest,
        ]);

        $generationRun->fill(['project_id' => $project->id])->save();

        Audit::log('generation.accepted', $project);

        return response()->json(new ProjectResource($project), 201);
    }
}
