import { Lock } from 'lucide-react';

// Shown when the Deep scan add-on is not part of this build.
export default function ProLocked() {
  return (
    <section className="panel rise flex flex-col items-center px-6 py-16 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-white/[0.04] text-lime">
        <Lock size={22} />
      </span>
      <h2 className="mt-5 text-[22px] font-light tracking-tight">Deep scan is coming</h2>
      <p className="mt-2 max-w-[440px] text-[13px] leading-relaxed text-mute">
        Duplicate files, look-alike photos and blurry shots in your own folders. It is not part of this build.
      </p>
    </section>
  );
}
