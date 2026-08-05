import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Plus, Trash2, StickyNote } from "lucide-react";
import { NOTE_CATEGORIES } from "../../types/customer";
import { EmptyState } from "./invoices-tab";

function categoryColor(cat: string) {
  switch (cat) {
    case "Sales":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Finance":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Visa":
      return "bg-violet-50 text-violet-700 border-violet-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

export function NotesTab({ customerId }: { customerId: number }) {
  const [category, setCategory] = useState(NOTE_CATEGORIES[0]);
  const [content, setContent] = useState("");
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["customer-notes", customerId],
    queryFn: async () => (await api.customers[":id"].notes.$get({ param: { id: String(customerId) } })).json(),
  });

  const addNote = useMutation({
    mutationFn: async () => {
      const res = await api.customers[":id"].notes.$post({
        param: { id: String(customerId) },
        json: { category, content },
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-notes", customerId] });
      setContent("");
    },
  });

  const deleteNote = useMutation({
    mutationFn: async (noteId: number) => {
      await api.customers[":id"].notes[":noteId"].$delete({
        param: { id: String(customerId), noteId: String(noteId) },
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customer-notes", customerId] }),
  });

  const list = query.data?.notes ?? [];

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (content.trim()) addNote.mutate();
        }}
        className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3"
      >
        <div className="flex items-center gap-2">
          {NOTE_CATEGORIES.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => setCategory(c)}
              className={`text-xs font-medium px-3 py-1.5 rounded-full border ${
                category === c ? categoryColor(c) : "bg-white text-gray-500 border-gray-200"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Add an internal note..."
          rows={2}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={addNote.isPending || !content.trim()}
            className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-xs font-medium px-4 py-2 rounded-lg"
          >
            <Plus size={14} /> Add Note
          </button>
        </div>
      </form>

      {query.isLoading ? (
        <div className="p-8 text-sm text-gray-400">Loading...</div>
      ) : list.length === 0 ? (
        <EmptyState icon={StickyNote} text="No notes yet." />
      ) : (
        <div className="space-y-2">
          {list.map((n: any) => (
            <div key={n.id} className="bg-white border border-gray-200 rounded-2xl p-4 flex items-start justify-between gap-3">
              <div>
                <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${categoryColor(n.category)}`}>
                  {n.category}
                </span>
                <div className="text-sm text-gray-800 mt-2">{n.content}</div>
                <div className="text-[11px] text-gray-400 mt-1">
                  {new Date(n.createdAt).toLocaleString()}
                </div>
              </div>
              <button onClick={() => deleteNote.mutate(n.id)} className="text-gray-300 hover:text-red-600 shrink-0">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
