import { create } from "zustand";
import { api, ApiError } from "@/lib/api";
import type { ProjectCard } from "@/lib/types";

export type ProjectSort = "updated_desc" | "name_asc" | "created_desc";

interface ProjectsState {
  list: ProjectCard[];
  loading: boolean;
  error: string | null;
  search: string;
  category: string;
  status: string;
  load: () => Promise<void>;
  setSearch: (s: string) => void;
  setCategory: (c: string) => void;
  setStatus: (s: string) => void;
  create: (input: { name: string; description?: string; category?: string; manifest?: never }) => Promise<ProjectCard>;
  duplicate: (id: string) => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
  archive: (id: string, archived: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
  setPinned: (id: string, pinned: boolean) => Promise<void>;
}

export const useProjects = create<ProjectsState>((set, get) => ({
  list: [],
  loading: false,
  error: null,
  search: "",
  category: "all",
  status: "all",

  load: async () => {
    set({ loading: true, error: null });
    try {
      const { search, category, status } = get();
      const list = await api.projects({ search, category, status });
      set({ list, loading: false });
    } catch (e) {
      set({ loading: false, error: (e as ApiError).message });
    }
  },
  setSearch: (s) => { set({ search: s }); void get().load(); },
  setCategory: (c) => { set({ category: c }); void get().load(); },
  setStatus: (s) => { set({ status: s }); void get().load(); },

  create: async (input) => {
    const created = await api.createProject(input);
    await get().load();
    return created;
  },
  duplicate: async (id) => {
    await api.duplicateProject(id);
    await get().load();
  },
  rename: async (id, name) => {
    await api.updateProject(id, { name });
    await get().load();
  },
  archive: async (id, archived) => {
    await api.archiveProject(id, archived);
    await get().load();
  },
  remove: async (id) => {
    await api.deleteProject(id);
    await get().load();
  },
  /* v1.5 — pinned projects float to the top of the workspace (server-side ordering) */
  setPinned: async (id, pinned) => {
    await api.setProjectPinned(id, pinned);
    await get().load();
  },
}));
