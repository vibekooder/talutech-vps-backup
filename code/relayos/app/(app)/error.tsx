"use client";
import { Tr } from "@/components/i18n-bits";
import { Button } from "@/components/ui";
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (<div className="mx-auto max-w-md space-y-3 py-16 text-center"><h1 className="text-lg font-semibold"><Tr s="Something went wrong" /></h1>
    <p role="alert" className="text-sm text-muted">{error.message || "Try again."}</p><Button onClick={reset}><Tr s="Try again" /></Button></div>);
}
