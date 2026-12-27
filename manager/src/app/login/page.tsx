import { LoginForm } from "@/components/inv/login-form";

export const metadata = { title: "FMF Manager · Accesso" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <LoginForm next={next && next.startsWith("/") && !next.startsWith("//") ? next : "/"} />;
}
