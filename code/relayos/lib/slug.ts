export function slugify(input: string): string {
  const base = input
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36).replace(/-+$/g, "");
  return base.length >= 2 ? base : "workspace";
}
export function makeSlug(name: string): string {
  return `${slugify(name)}-${crypto.randomUUID().slice(0, 6)}`;
}
