import { AdDetail, adTitle } from "@/components/gallery/AdDetail";

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }) {
  return adTitle((await params).name);
}

export default function Page({ params, searchParams }: { params: Promise<{ name: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AdDetail name={params.then((p) => p.name)} origin={{ kind: "gallery" }} searchParams={searchParams} />;
}
