import { Button } from '@/components/ui/button';
import Link from 'next/link';

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4">
      <div className="text-center">
        <h1 className="text-h1 tracking-tight">Voxora</h1>
        <p className="text-body text-foreground-secondary mt-4 max-w-md">
          AI-powered Text-to-Speech focused on fast, reliable voice generation.
        </p>
        <div className="mt-8">
          <Link href="/login">
            <Button size="lg">Get Started</Button>
          </Link>
        </div>
      </div>
    </main>
  );
}
