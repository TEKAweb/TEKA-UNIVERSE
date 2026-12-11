<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\QuotaExceededException;
use App\Http\Controllers\Concerns\InteractsWithPagination;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreProjectRequest;
use App\Http\Requests\UpdateProjectRequest;
use App\Http\Resources\ProjectCardResource;
use App\Http\Resources\ProjectResource;
use App\Models\Project;
use App\Services\Projects\ProjectService;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class ProjectController extends Controller
{
    use InteractsWithPagination;

    public function __construct(private readonly ProjectService $projects)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $query = Project::query()->where('user_id', $request->user()->id);

        $search = trim((string) $request->query('search', ''));

        if ($search !== '') {
            $query->where(function ($builder) use ($search): void {
                $builder->where('name', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%");
            });
        }

        $category = $request->query('category');

        if (is_string($category) && $category !== '') {
            $query->where('category', $category);
        }

        $status = $request->query('status');

        if (is_string($status) && $status !== '') {
            $query->where('status', $status);
        }

        // Whitelisted sorts only (docs/API.md §Conventions).
        match ((string) $request->query('sort', 'updated_desc')) {
            'name_asc' => $query->orderBy('name'),
            'created_desc' => $query->orderByDesc('created_at'),
            default => $query->orderByDesc('updated_at'),
        };

        $items = $query->paginate($this->perPage($request, 12));

        return response()->json([
            'data' => ProjectCardResource::collection($items->items())->resolve(),
            'meta' => $this->paginationMeta($items),
        ]);
    }

    public function store(StoreProjectRequest $request): JsonResponse
    {
        try {
            $project = $this->projects->create($request->user(), $request->validated());
        } catch (QuotaExceededException $exception) {
            return response()->json([
                'code' => 'quota_exceeded',
                'message' => $exception->getMessage(),
            ], 422);
        }

        Audit::log('project.created', $project);

        return response()->json(new ProjectResource($project), 201);
    }

    public function show(Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        return response()->json(new ProjectResource($project));
    }

    public function update(UpdateProjectRequest $request, Project $project): JsonResponse
    {
        $this->authorize('update', $project);

        $project->fill($request->validated());
        $project->save();

        Audit::log('project.updated', $project);

        return response()->json(new ProjectResource($project));
    }

    public function destroy(Project $project): Response
    {
        $this->authorize('delete', $project);

        $project->delete(); // soft delete

        Audit::log('project.deleted', $project);

        return response()->noContent();
    }

    public function duplicate(Project $project): JsonResponse
    {
        $this->authorize('duplicate', $project);

        $copy = $this->projects->duplicate($project);

        Audit::log('project.duplicated', $copy);

        return response()->json(new ProjectResource($copy), 201);
    }

    public function archive(Project $project): JsonResponse
    {
        $this->authorize('archive', $project);

        $project->update(['status' => 'archived']);

        return response()->json(new ProjectResource($project));
    }

    public function unarchive(Project $project): JsonResponse
    {
        $this->authorize('unarchive', $project);

        $project->update(['status' => 'draft']);

        return response()->json(new ProjectResource($project));
    }

    public function touch(Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        $project->forceFill(['last_opened_at' => now()])->save();

        return response()->json([
            'last_opened_at' => $project->last_opened_at?->toISOString(),
        ]);
    }
}
