import Link from "next/link";
import {
  COPYRIGHT_NOTICE,
  IP_SHORT,
  LIABILITY_DISCLAIMER,
  LEGAL_PRODUCT_NAME,
} from "@/lib/legal";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-[#e8dcc8]/15 bg-[#071018] px-4 py-10 sm:px-6">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 text-xs leading-relaxed text-[#9bb0b8]">
        <p className="text-[10px] leading-snug text-[#9bb0b8]/55">{IP_SHORT}</p>
        <p>{COPYRIGHT_NOTICE}</p>
        <p className="max-w-4xl text-[#9bb0b8]/95">{LIABILITY_DISCLAIMER}</p>
        <p>
          These IP notices and liability disclaimers are part of the product and are intended to
          apply to {LEGAL_PRODUCT_NAME} and any future assignee or operator of this product.
        </p>
        <nav aria-label="Legal" className="flex flex-wrap gap-4 pt-2 text-sm">
          <Link className="text-[#2a9d8f] hover:underline" href="/terms">
            Terms of Use
          </Link>
          <Link className="text-[#2a9d8f] hover:underline" href="/privacy">
            Privacy Policy
          </Link>
          <a className="text-[#2a9d8f] hover:underline" href="#check">
            Back to lookup
          </a>
        </nav>
      </div>
    </footer>
  );
}
