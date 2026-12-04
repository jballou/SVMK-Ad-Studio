import { AdDetail, adTitle } from "@/components/gallery/AdDetail";

export async function generateMetadata({ params }: { params: Promise<{ key: string; name: string }> }) {
  return adTitle((await params).name);
}

export default function Page({ params, searchParams }: { params: Promise<{ key: string; name: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AdDetailFor params={params} searchParams={searchParams} />;
}

async function AdDetailFor({ params, searchParams }: { params: Promise<{ key: string; name: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { key, name } = await params;
  return <AdDetail name={Promise.resolve(name)} origin={{ kind: "landing", key }} searchParams={searchParams} />;
}
