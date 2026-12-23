import { useState, type ChangeEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, FileUp } from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/cn";

type Tab = "website" | "files" | "text";

export function AddSources() {
  const { botId } = useParams();
  const navigate = useNavigate();
  const bot = useQuery(api.bots.get, { botId: botId as never });
  const createUrl = useMutation(api.sources.createUrl);
  const createText = useMutation(api.sources.createText);
  const createFile = useMutation(api.sources.createFile);
  const generateUploadUrl = useMutation(api.sources.generateUploadUrl);

  const [tab, setTab] = useState<Tab>("website");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);

  const canEdit = bot?.role !== "viewer";

  const submitUrl = async () => {
    setError(null);
    setBusy(true);
    try {
      await createUrl({ botId: botId as never, url });
      navigate(`/app/bots/${botId}/knowledge`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add this website.");
    } finally {
      setBusy(false);
    }
  };

  const submitText = async () => {
    setError(null);
    setBusy(true);
    try {
      await createText({ botId: botId as never, title, text });
      navigate(`/app/bots/${botId}/knowledge`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add this text.");
    } finally {
      setBusy(false);
    }
  };

  const onFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      if (files.length > 10) throw new Error("Upload 10 files at a time or fewer.");
      for (const file of files) {
        if (file.size > 15 * 1024 * 1024) throw new Error(`${file.name} is larger than 15 MB.`);
        setUploading(file.name);
        const postUrl = await generateUploadUrl({ botId: botId as never });
        const response = await fetch(postUrl, {
          method: "POST",
          headers: { "content-type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!response.ok) throw new Error(`Upload failed for ${file.name}.`);
        const { storageId } = (await response.json()) as { storageId: string };
        const isImage = file.type.startsWith("image/");
        await createFile({
          botId: botId as never,
          title: file.name,
          storageId: storageId as never,
          mime: file.type || "application/octet-stream",
          kind: isImage ? "image" : "file",
        });
      }
      navigate(`/app/bots/${botId}/knowledge`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(null);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div className="flex items-center gap-3">
        <Link
          to={`/app/bots/${botId}/knowledge`}
          aria-label="Back to knowledge"
          className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>
        <div>
          <p className="text-[13px] text-[var(--text-3)]">{bot?.bot.name ?? "Bot"}</p>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Add sources</h1>
        </div>
      </div>

      <div className="flex gap-1 rounded-full bg-[var(--bg-surface-2)] p-1" role="tablist" aria-label="Source type">
        {(
          [
            { key: "website", label: "Website" },
            { key: "files", label: "Files" },
            { key: "text", label: "Paste text" },
          ] as Array<{ key: Tab; label: string }>
        ).map((item) => (
          <button
            key={item.key}
            role="tab"
            type="button"
            aria-selected={tab === item.key}
            onClick={() => {
              setTab(item.key);
              setError(null);
            }}
            className={cn(
              "min-h-[40px] flex-1 cursor-pointer rounded-full border-0 text-[14px] font-medium",
              tab === item.key
                ? "bg-[var(--bg-surface)] text-[var(--text-1)] shadow-[var(--sh-1)]"
                : "bg-transparent text-[var(--text-2)]",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <Card className="flex flex-col gap-4">
        {tab === "website" && (
          <>
            <div>
              <label htmlFor="source-url" className="text-[13px] font-medium text-[var(--text-2)]">
                Website address
              </label>
              <Input
                id="source-url"
                className="mt-1.5"
                placeholder="yourshop.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={!canEdit || busy}
              />
              <p className="mt-2 text-[12px] text-[var(--text-3)]">
                Parley reads the given page and follows links on the same site, up to your plan page limit.
              </p>
            </div>
            <Button onClick={() => void submitUrl()} disabled={!canEdit || busy || !url.trim()}>
              {busy ? "Adding…" : "Crawl website"}
            </Button>
          </>
        )}

        {tab === "files" && (
          <>
            <label
              htmlFor="source-files"
              className="flex cursor-pointer flex-col items-center gap-2 rounded-[var(--r-lg)] bg-[var(--bg-surface-2)] px-6 py-10 text-center"
            >
              <FileUp size={24} strokeWidth={1.5} className="text-[var(--text-3)]" aria-hidden="true" />
              <span className="text-[15px] font-medium">
                {uploading ? `Uploading ${uploading}…` : "Drop files here or choose files"}
              </span>
              <span className="text-[12px] text-[var(--text-3)]">PDF, DOCX, JPG or PNG. Up to 15 MB per file.</span>
              <input
                id="source-files"
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={!canEdit || busy}
                onChange={(e) => void onFiles(e)}
              />
            </label>
            <p className="text-[12px] text-[var(--text-3)]">
              Uploads are stored privately. Parley reads PDF, DOCX, text files and photos into facts for your review.
            </p>
          </>
        )}

        {tab === "text" && (
          <>
            <div>
              <label htmlFor="source-title" className="text-[13px] font-medium text-[var(--text-2)]">
                Title
              </label>
              <Input
                id="source-title"
                className="mt-1.5"
                placeholder="Price list"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={!canEdit || busy}
              />
            </div>
            <div>
              <label htmlFor="source-text" className="text-[13px] font-medium text-[var(--text-2)]">
                Text
              </label>
              <textarea
                id="source-text"
                rows={8}
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={!canEdit || busy}
                placeholder="Paste your prices, delivery details, policies, or FAQs."
                className="mt-1.5 w-full rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface)] px-3.5 py-3 text-[15px] text-[var(--text-1)] shadow-[var(--sh-1)] placeholder:text-[var(--text-3)] focus:shadow-[0_0_0_1.5px_var(--accent)] focus:outline-none"
              />
            </div>
            <Button onClick={() => void submitText()} disabled={!canEdit || busy || !title.trim() || !text.trim()}>
              {busy ? "Adding…" : "Add text"}
            </Button>
          </>
        )}

        {!canEdit && (
          <p className="text-[13px] text-[var(--text-3)]">Ask an admin to add sources. Viewers can read only.</p>
        )}
        {error && (
          <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
            {error}
          </p>
        )}
      </Card>
    </div>
  );
}
