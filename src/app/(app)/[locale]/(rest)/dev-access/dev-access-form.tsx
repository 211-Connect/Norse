'use client';

import { type FormEvent, useState } from 'react';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { Input } from '@/app/(app)/shared/components/ui/input';
import { Label } from '@/app/(app)/shared/components/ui/label';
import {
  withOptionalCustomBasePath,
  withOptionalTrailingSlash,
} from '@/app/(app)/shared/lib/utils';

type Step = 'email' | 'code';

const ERROR_MESSAGES: Record<string, string> = {
  invalid_request: 'Enter a valid email address.',
  invalid_code:
    'That code is not right or has expired. Check the email, or ask for a new code.',
  rate_limited: 'Too many tries. Wait a few minutes and try again.',
  unavailable: 'Something went wrong on our side. Try again in a moment.',
};

async function post(path: string, body: unknown): Promise<string | null> {
  try {
    const response = await fetch(
      withOptionalTrailingSlash(withOptionalCustomBasePath(path)),
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    if (response.ok) return null;
    const json = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    return json?.error ?? 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export function DevAccessForm({ redirectTo }: { redirectTo: string }) {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const requestCode = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const failure = await post('/api/dev-access/request-code', { email });
    setPending(false);
    if (failure) {
      setError(failure);
      return;
    }
    setCode('');
    setStep('code');
  };

  const verifyCode = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const failure = await post('/api/dev-access/verify-code', { email, code });
    if (failure) {
      setPending(false);
      setError(failure);
      return;
    }
    // A full load: the proxy must see the new cookie.
    window.location.assign(withOptionalCustomBasePath(redirectTo));
  };

  const errorText = error
    ? (ERROR_MESSAGES[error] ?? ERROR_MESSAGES.unavailable)
    : null;

  return (
    <div className="space-y-4">
      {step === 'email' ? (
        <form className="space-y-3" onSubmit={requestCode}>
          <div className="space-y-1">
            <Label htmlFor="dev-access-email">Email</Label>
            <Input
              id="dev-access-email"
              data-testid="dev-access-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={pending}
            data-testid="dev-access-request-code"
          >
            {pending ? 'Sending…' : 'Send me a code'}
          </Button>
        </form>
      ) : (
        <form
          className="space-y-3"
          onSubmit={verifyCode}
          data-testid="dev-access-code-step"
        >
          <p className="text-sm" role="status">
            If <strong>{email}</strong> has access to this site, a 6-digit code
            is on its way. It works for 10 minutes.
          </p>
          <div className="space-y-1">
            <Label htmlFor="dev-access-code">Code</Label>
            <Input
              id="dev-access-code"
              data-testid="dev-access-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, ''))
              }
            />
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={pending}
            data-testid="dev-access-verify-code"
          >
            {pending ? 'Checking…' : 'Continue'}
          </Button>
          <button
            type="button"
            className="text-sm underline"
            onClick={() => {
              setStep('email');
              setError(null);
            }}
          >
            Use another email or send a new code
          </button>
        </form>
      )}
      {errorText ? (
        <p
          className="text-destructive text-sm"
          role="alert"
          data-testid="dev-access-error"
        >
          {errorText}
        </p>
      ) : null}
    </div>
  );
}
