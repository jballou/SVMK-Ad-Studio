import { AdDetail, adTitle } from "@/components/gallery/AdDetail";

type P = Promise<{ key: string; name: string }>;

export async function generateMetadata({ params }: { params: P }) {
  return adTitle((await params).name);
}

export default function Page({ params, searchParams }: { params: P; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AdDetail name={params.then((p) => p.name)} origin={params.then((p) => ({ kind: "landing" as const, key: p.key }))} searchParams={searchParams} />;
}
