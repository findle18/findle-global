import RepInbox from './RepInbox';

export default async function RepPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <RepInbox token={token} />;
}
