<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreVersionRequest;
use App\Http\Resources\ProjectResource;
use App\Http\Resources\ProjectVersionResource;
use App\Models\Project;
use App\Services\Projects\ProjectService;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ProjectVersionController extends Controller
{
    public function __construct(private readonly ProjectService $projects)
    {
    }

    public function index(Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        $versions = $project->versions()->get(); // already ordered by version desc

        return response()->json([
            'data' => ProjectVersionResource::collection($versions->all())->resolve(),
        ]);
    }

    public function store(StoreVersionRequest $request, Project $project): JsonResponse
    {
        $this->authorize('saveVersion', $project);

        $version = $this->projects->saveVersion(
            $project,
            $request->validated('manifest'),
            $request->validated('message'),
            $request->user(),
        );

        return response()->json(new ProjectVersionResource($version), 201);
    }

    public function restore(Request $request, Project $project, int $version): JsonResponse
    {
        $this->authorize('restoreVersion', $project);

        // Unknown version numbers surface as 404 (restoreVersion uses firstOrFail).
        $this->projects->restoreVersion($project, $version, $request->user());

        Audit::log('project.restored', $project);

        return response()->json(new ProjectResource($project->fresh()));
    }
}
