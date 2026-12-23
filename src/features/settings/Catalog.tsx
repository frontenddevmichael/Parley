import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { BotPageHeader } from "@/components/BotPageHeader";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatNaira } from "@/lib/format";
import { Check, Package, Plus, Trash2, Upload, X } from "@/components/icons";
import { lineField, textAction } from "@/features/builder/controls";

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

const quietButton =
  "inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 rounded-full border-0 bg-transparent px-2 text-[13px] text-[var(--text-2)] transition-colors hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)] disabled:cursor-not-allowed disabled:opacity-40";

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

  const productThumb = (product: ProductRow, size: string) =>
    product.imageUrl ? (
      <img src={product.imageUrl} alt="" className={`${size} shrink-0 rounded-[10px] object-cover`} />
    ) : (
      <span
        aria-hidden="true"
        className={`${size} flex shrink-0 items-center justify-center rounded-[10px] bg-[var(--bg-surface-2)] text-[11px] font-medium text-[var(--text-3)]`}
      >
        {product.name.slice(0, 2).toUpperCase()}
      </span>
    );

  const factLink = (product: ProductRow, className = "") =>
    product.factId ? (
      <Link
        to={`/app/bots/${botId}/knowledge/f/${product.factId}`}
        className={`inline-flex items-center gap-1 text-[12px] text-[var(--text-2)] underline decoration-[var(--line)] underline-offset-2 transition-colors hover:text-[var(--text-1)] ${className}`}
      >
        <Check size={13} aria-hidden="true" />
        Confirmed fact
      </Link>
    ) : (
      <span className={`text-[12px] text-[var(--text-3)] ${className}`}>No fact yet</span>
    );

  const availability = (product: ProductRow) => (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-2)]">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${product.available ? "bg-[var(--ok)]" : "bg-[var(--text-3)]"}`}
      />
      {product.available ? "Available" : "Unavailable"}
    </span>
  );

  const rowActions = (product: ProductRow) =>
    canEdit ? (
      <div className="flex items-center justify-end gap-1">
        <button type="button" disabled={busy} onClick={() => startEdit(product)} className={textAction}>
          Edit
        </button>
        <button
          type="button"
          disabled={busy}
          aria-label={`Remove ${product.name}`}
          onClick={() => void deleteProduct(product)}
          className={quietButton}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>
    ) : null;

  return (
    <div className="flex flex-col gap-8">
      <BotPageHeader
        botId={botId}
        botName={botName}
        title="Catalog"
        actions={
          canEdit && !draft && products.length > 0 ? (
            <Button
              size="sm"
              onClick={() => {
                setError(null);
                setDraft({ ...EMPTY_DRAFT });
              }}
            >
              <Plus size={16} aria-hidden="true" />
              Add product
            </Button>
          ) : undefined
        }
      />

      {error && (
        <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
          {error}
        </p>
      )}

      {draft && (
        <form
          className="flex flex-col gap-5 border-t border-[var(--line)] pt-6"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-medium">{draft.productId ? "Edit product" : "Add product"}</h2>
            <button
              type="button"
              onClick={() => setDraft(null)}
              aria-label="Close product form"
              className={quietButton}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2">
            <label className="block">
              <span className="block text-[12px] font-medium text-[var(--text-2)]">Product name</span>
              <input
                aria-label="Product name"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="e.g. Ankara wrap dress"
                className={`${lineField} mt-2 h-10 text-[15px]`}
              />
            </label>
            <label className="block">
              <span className="block text-[12px] font-medium text-[var(--text-2)]">Price in Naira</span>
              <input
                aria-label="Price in Naira"
                value={draft.price}
                onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                placeholder="2500"
                inputMode="decimal"
                className={`tabular ${lineField} mt-2 h-10 text-[15px]`}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="block text-[12px] font-medium text-[var(--text-2)]">Description</span>
              <textarea
                aria-label="Product description"
                rows={3}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Sizes, colours, materials, delivery notes"
                className={`${lineField} mt-2 resize-y pb-1.5 text-[15px] leading-6`}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <label className="flex items-center gap-2.5 text-[13px] text-[var(--text-2)]">
              <input
                type="checkbox"
                checked={draft.available}
                onChange={(e) => setDraft({ ...draft, available: e.target.checked })}
                style={{ accentColor: "var(--ink)" }}
                className="h-4 w-4"
              />
              Available to order
            </label>
            <div className="flex flex-wrap items-center gap-3">
              {draft.imageUrl ? (
                <img src={draft.imageUrl} alt="Product" className="h-10 w-10 rounded-[10px] object-cover" />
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
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className={textAction}
              >
                <Upload size={14} aria-hidden="true" />
                {uploading ? "Uploading…" : draft.imageStorageId ? "Replace image" : "Add image"}
              </button>
              {draft.imageStorageId && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, imageStorageId: null, imageUrl: null })}
                  className="min-h-[40px] cursor-pointer border-0 bg-transparent px-1 text-[13px] text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
                >
                  Remove image
                </button>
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

      {products.length === 0 ? (
        <div className="flex flex-col items-start gap-3 border-t border-[var(--line)] pt-8">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <Package size={20} aria-hidden="true" />
          </span>
          <h2 className="text-[24px] leading-[30px] font-semibold tracking-[-0.025em]">No products yet</h2>
          <p className="max-w-md text-[14px] leading-6 text-[var(--text-2)]">
            Products become confirmed facts, so Parley can answer price and stock questions.
          </p>
          {canEdit && (
            <Button
              size="sm"
              className="mt-1"
              onClick={() => setDraft({ ...EMPTY_DRAFT })}
            >
              <Plus size={16} aria-hidden="true" />
              Add product
            </Button>
          )}
        </div>
      ) : (
        <>
          <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] border-t border-[var(--line)] p-0 sm:hidden">
            {products.map((product) => (
              <li key={product._id} className="flex flex-col gap-3 py-4">
                <div className="flex items-center gap-3">
                  {productThumb(product, "h-10 w-10")}
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-[var(--text-1)]">{product.name}</p>
                    {product.description && (
                      <p className="mt-0.5 text-[12px] leading-5 text-[var(--text-3)]">{product.description}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <span className="tabular text-[14px] text-[var(--text-1)]">{formatNaira(product.priceKobo)}</span>
                  {availability(product)}
                  {factLink(product)}
                </div>
                {rowActions(product)}
              </li>
            ))}
          </ul>

          <div className="hidden sm:block">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-[var(--line)] text-[12px] text-[var(--text-3)]">
                  <th className="py-2.5 pr-4 font-medium">Product</th>
                  <th className="py-2.5 pl-4 pr-4 font-medium">Price</th>
                  <th className="py-2.5 pl-4 pr-4 font-medium">Availability</th>
                  <th className="py-2.5 pl-4 pr-4 font-medium">Fact</th>
                  {canEdit && (
                    <th className="py-2.5 pl-4 text-right font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product._id} className="border-b border-[var(--line)] last:border-0">
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-3">
                        {productThumb(product, "h-10 w-10")}
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--text-1)]">{product.name}</p>
                          {product.description && (
                            <p className="mt-0.5 max-w-xs text-[12px] leading-5 text-[var(--text-3)]">
                              {product.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="tabular whitespace-nowrap py-4 pl-4 pr-4 text-[var(--text-1)]">
                      {formatNaira(product.priceKobo)}
                    </td>
                    <td className="whitespace-nowrap py-4 pl-4 pr-4">{availability(product)}</td>
                    <td className="whitespace-nowrap py-4 pl-4 pr-4">{factLink(product)}</td>
                    {canEdit && <td className="py-4 pl-4 text-right">{rowActions(product)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!canEdit && (
        <p className="text-[12px] text-[var(--text-3)]">Ask an admin to change the catalog.</p>
      )}
    </div>
  );
}
