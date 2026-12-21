import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatNaira } from "@/lib/format";
import { ArrowLeft, Check, Package, Plus, Trash2, Upload, X } from "@/components/icons";

type ProductRow = {
  _id: string;
  name: string;
  description: string | null;
  priceKobo: number;
  available: boolean;
  imageStorageId: string | null;
  imageUrl: string | null;
  factId: string | null;
};

type Draft = {
  productId?: string;
  name: string;
  price: string;
  available: boolean;
  description: string;
  imageStorageId?: string | null;
  imageUrl?: string | null;
};

const EMPTY_DRAFT: Draft = { name: "", price: "", available: true, description: "" };

function priceToKobo(value: string): number | null {
  const cleaned = value.replace(/[₦,\s]/g, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const naira = Number(cleaned);
  if (!Number.isFinite(naira)) return null;
  return Math.round(naira * 100);
}

export function Catalog() {
  const { botId } = useParams();
  const data = useQuery(api.bots.get, { botId: botId as never });
  const catalog = useQuery(api.products.list, { botId: botId as never });
  const upsert = useMutation(api.products.upsert);
  const remove = useMutation(api.products.remove);
  const generateUploadUrl = useMutation(api.products.generateImageUploadUrl);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (data === undefined || catalog === undefined) {
    return <Skeleton className="h-[420px] w-full" />;
  }
  const botName = data.bot.name;
  const canEdit = catalog.role !== "viewer";
  const products = catalog.products as ProductRow[];

  const startEdit = (product: ProductRow) => {
    setError(null);
    setDraft({
      productId: product._id,
      name: product.name,
      price: (product.priceKobo / 100).toFixed(product.priceKobo % 100 === 0 ? 0 : 2),
      available: product.available,
      description: product.description ?? "",
      imageStorageId: product.imageStorageId,
      imageUrl: product.imageUrl,
    });
  };

  const uploadImage = async (file: File) => {
    setError(null);
    if (!draft) return;
    if (!/^image\//.test(file.type)) {
      setError("Choose an image file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Keep the image under 5 MB.");
      return;
    }
    setUploading(true);
    try {
      const url = await generateUploadUrl({ botId: botId as never });
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("The image upload failed. Try again.");
      const payload = (await response.json()) as { storageId?: string };
      if (!payload.storageId) throw new Error("The image upload returned no id.");
      setDraft((current) =>
        current
          ? { ...current, imageStorageId: payload.storageId!, imageUrl: URL.createObjectURL(file) }
          : current,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "The image upload failed. Try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const save = async () => {
    if (!draft || busy) return;
    setError(null);
    const priceKobo = priceToKobo(draft.price);
    if (!draft.name.trim()) {
      setError("Add a product name.");
      return;
    }
    if (priceKobo === null) {
      setError("Enter a price like 2500 or 2500.50.");
      return;
    }
    setBusy(true);
    try {
      await upsert({
        botId: botId as never,
        ...(draft.productId ? { productId: draft.productId as never } : {}),
        name: draft.name,
        priceKobo,
        available: draft.available,
        description: draft.description,
        ...(draft.imageStorageId !== undefined ? { imageStorageId: draft.imageStorageId as never } : {}),
      });
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the product.");
    } finally {
      setBusy(false);
    }
  };

  const deleteProduct = async (product: ProductRow) => {
    setError(null);
    setBusy(true);
    try {
      await remove({ productId: product._id as never });
      if (draft?.productId === product._id) setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the product.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to={`/app/bots/${botId}/knowledge`}
            aria-label="Back to knowledge"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]"
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          <div>
            <p className="text-[13px] text-[var(--text-3)]">{botName}</p>
            <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Catalog</h1>
          </div>
        </div>
        {canEdit && !draft && products.length > 0 && (
          <Button size="sm" onClick={() => { setError(null); setDraft({ ...EMPTY_DRAFT }); }}>
            <Plus size={16} aria-hidden="true" />
            Add product
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
          {error}
        </p>
      )}

      {draft && (
        <form
          className="flex flex-col gap-4 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-semibold">{draft.productId ? "Edit product" : "Add product"}</h2>
            <button
              type="button"
              onClick={() => setDraft(null)}
              aria-label="Close product form"
              className="cursor-pointer border-0 bg-transparent p-1 text-[var(--text-2)]"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-2)]">
              Product name
              <Input
                aria-label="Product name"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="e.g. Ankara wrap dress"
                className="h-10 text-[14px]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-2)]">
              Price in Naira
              <Input
                aria-label="Price in Naira"
                value={draft.price}
                onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                placeholder="2500"
                inputMode="decimal"
                className="h-10 text-[14px]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--text-2)] sm:col-span-2">
              Description
              <textarea
                aria-label="Product description"
                rows={3}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Sizes, colours, materials, delivery notes"
                className="min-h-[80px] resize-y rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 py-2.5 text-[14px] focus:outline-none focus:shadow-[0_0_0_1.5px_var(--accent)]"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[13px] text-[var(--text-2)]">
              <input
                type="checkbox"
                checked={draft.available}
                onChange={(e) => setDraft({ ...draft, available: e.target.checked })}
              />
              Available to order
            </label>
            <div className="flex items-center gap-2">
              {draft.imageUrl ? (
                <img
                  src={draft.imageUrl}
                  alt="Product"
                  className="h-10 w-10 rounded-[var(--r-xs)] object-cover"
                />
              ) : null}
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadImage(file);
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={14} aria-hidden="true" />
                {uploading ? "Uploading…" : draft.imageStorageId ? "Replace image" : "Add image"}
              </Button>
              {draft.imageStorageId && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setDraft({ ...draft, imageStorageId: null, imageUrl: null })}
                >
                  Remove image
                </Button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy || uploading}>
              {busy ? "Saving…" : "Save product"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      <section className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-1)]">
        {products.length === 0 ? (
          <div className="flex flex-col items-start gap-2 p-6">
            <span className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-3)]">
              <Package size={20} aria-hidden="true" />
            </span>
            <h2 className="text-[16px] font-semibold">No products yet</h2>
            <p className="text-[13px] leading-5 text-[var(--text-3)]">
              Products become confirmed facts, so Parley can answer price and stock questions.
            </p>
            {canEdit && (
              <Button size="sm" className="mt-2" onClick={() => setDraft({ ...EMPTY_DRAFT })}>
                <Plus size={16} aria-hidden="true" />
                Add product
              </Button>
            )}
          </div>
        ) : (
          <>
          <ul className="flex flex-col sm:hidden">
            {products.map((product) => (
              <li key={product._id} className="flex flex-col gap-3 p-4">
                <div className="flex items-center gap-3">
                  {product.imageUrl ? (
                    <img src={product.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-[var(--r-xs)] object-cover" />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-xs)] bg-[var(--bg-surface-2)] text-[12px] font-medium text-[var(--text-3)]">
                      {product.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{product.name}</p>
                    {product.description && (
                      <p className="mt-0.5 text-[12px] leading-5 text-[var(--text-3)]">{product.description}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tabular text-[14px] font-medium">{formatNaira(product.priceKobo)}</span>
                  <Chip tone={product.available ? "success" : "neutral"}>
                    {product.available ? "Available" : "Unavailable"}
                  </Chip>
                  {product.factId && (
                    <Link
                      to={`/app/bots/${botId}/knowledge/f/${product.factId}`}
                      className="inline-flex items-center gap-1 text-[12px] text-[var(--accent)] underline underline-offset-2"
                    >
                      <Check size={13} aria-hidden="true" />
                      Confirmed fact
                    </Link>
                  )}
                </div>
                {canEdit && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => startEdit(product)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Remove ${product.name}`}
                      onClick={() => void deleteProduct(product)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="text-[12px] text-[var(--text-3)]">
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Price</th>
                  <th className="px-4 py-3 font-medium">Availability</th>
                  <th className="px-4 py-3 font-medium">Fact</th>
                  {canEdit && <th className="px-4 py-3 font-medium"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product._id} className="align-top">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {product.imageUrl ? (
                          <img
                            src={product.imageUrl}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-[var(--r-xs)] object-cover"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-xs)] bg-[var(--bg-surface-2)] text-[12px] font-medium text-[var(--text-3)]">
                            {product.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-medium">{product.name}</p>
                          {product.description && (
                            <p className="mt-0.5 max-w-xs text-[12px] leading-5 text-[var(--text-3)]">
                              {product.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="tabular px-4 py-3">{formatNaira(product.priceKobo)}</td>
                    <td className="px-4 py-3">
                      <Chip tone={product.available ? "success" : "neutral"}>
                        {product.available ? "Available" : "Unavailable"}
                      </Chip>
                    </td>
                    <td className="px-4 py-3">
                      {product.factId ? (
                        <Link
                          to={`/app/bots/${botId}/knowledge/f/${product.factId}`}
                          className="inline-flex items-center gap-1 text-[13px] text-[var(--accent)] underline underline-offset-2"
                        >
                          <Check size={14} aria-hidden="true" />
                          Confirmed fact
                        </Link>
                      ) : (
                        <span className="text-[13px] text-[var(--text-3)]">No fact yet</span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="secondary" disabled={busy} onClick={() => startEdit(product)}>
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            aria-label={`Remove ${product.name}`}
                            onClick={() => void deleteProduct(product)}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
      {!canEdit && (
        <p className="text-[12px] text-[var(--text-3)]">Ask an admin to change the catalog.</p>
      )}
    </div>
  );
}
