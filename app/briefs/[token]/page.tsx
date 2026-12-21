import BriefView from './BriefView';

export default async function BriefPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <BriefView token={token} />;
}
