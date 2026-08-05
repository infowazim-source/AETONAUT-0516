import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Upload, Trash2, FileArchive, Download, Eye } from "lucide-react";
import { DOC_CATEGORIES } from "../../types/customer";
import { EmptyState } from "./invoices-tab";

export function DocumentsTab({ customerId }: { customerId: number }) {
  const [category, setCategory] = useState(DOC_CATEGORIES[0]);
  const [expiryDate, setExpiryDate] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["customer-documents", customerId],
    queryFn: async () => (await api.customers[":id"].documents.$get({ param: { id: String(customerId) } })).json(),
  });

  const deleteDoc = useMutation({
    mutationFn: async (docId: number) => {
      await api.customers[":id"].documents[":docId"].$delete({
        param: { id: String(customerId), docId: String(docId) },
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customer-documents", customerId] }),
  });

  const uploadFile = async (file: File) => {
    setUploading(true);
    try {
      const presignRes = await api.customers[":id"].documents.presign.$post({
        param: { id: String(customerId) },
        json: { filename: file.name, contentType: file.type || "application/octet-stream" },
      });
      const { url, key } = await presignRes.json();

      await fetch(url, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type || "application/octet-stream" },
      });

      await api.customers[":id"].documents.$post({
        param: { id: String(customerId) },
        json: {
          category,
          fileName: file.name,
          fileKey: key,
          contentType: file.type,
          expiryDate: expiryDate || undefined,
        },
      });

      queryClient.invalidateQueries({ queryKey: ["customer-documents", customerId] });
    } finally {
      setUploading(false);
    }
  };

  const list = query.data?.documents ?? [];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-gray-200 rounded-2xl p-4 flex items-center gap-3">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="border border-gray-200 rounded-lg px-3 py-2 text-xs"
        >
          {DOC_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input
          type="date"
          value={expiryDate}
          onChange={(e) => setExpiryDate(e.target.value)}
          placeholder="Expiry date (optional)"
          className="border border-gray-200 rounded-lg px-3 py-2 text-xs"
        />
        <div className="flex-1" />
        <span className="text-[11px] text-gray-400">Category + expiry apply to next upload</span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file) uploadFile(file);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-8 flex flex-col items-center gap-2 cursor-pointer transition-colors ${
          dragOver ? "border-blue-500 bg-blue-50/50" : "border-gray-200 bg-white hover:border-gray-300"
        }`}
      >
        <Upload size={22} className="text-gray-400" />
        <div className="text-sm text-gray-600">
          {uploading ? "Uploading..." : "Drag & drop a file, or click to browse"}
        </div>
        <div className="text-[11px] text-gray-400">Passport copies, visa copies, NIC, photos, supporting docs</div>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) uploadFile(file);
            e.target.value = "";
          }}
        />
      </div>

      {query.isLoading ? (
        <div className="p-8 text-sm text-gray-400">Loading...</div>
      ) : list.length === 0 ? (
        <EmptyState icon={FileArchive} text="No documents uploaded yet." />
      ) : (
        <div className="grid grid-cols-3 gap-3">
          {list.map((doc: any) => {
            const isExpiringSoon =
              doc.expiryDate && new Date(doc.expiryDate) < new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
            return (
              <div key={doc.id} className="bg-white border border-gray-200 rounded-2xl p-4">
                <div className="flex items-start justify-between mb-2">
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    {doc.category}
                  </span>
                  <button onClick={() => deleteDoc.mutate(doc.id)} className="text-gray-300 hover:text-red-600">
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="text-xs font-medium text-gray-900 truncate mb-1">{doc.fileName}</div>
                {doc.expiryDate && (
                  <div className={`text-[11px] mb-2 ${isExpiringSoon ? "text-red-600 font-medium" : "text-gray-400"}`}>
                    Expires {doc.expiryDate} {isExpiringSoon ? "⚠ soon" : ""}
                  </div>
                )}
                <div className="flex items-center gap-3 mt-2">
                  <a href={doc.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[11px] text-blue-600 font-medium">
                    <Eye size={12} /> Preview
                  </a>
                  <a href={doc.url} download={doc.fileName} className="flex items-center gap-1 text-[11px] text-gray-500 font-medium">
                    <Download size={12} /> Download
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
