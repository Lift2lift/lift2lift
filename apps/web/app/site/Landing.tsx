import Link from 'next/link';
import { SitePage } from './Chrome';
import s from './site.module.css';

/**
 * The home page for signed-out visitors (signed-in visitors get the ride
 * board at the same URL). Plain HTML, so it shows without an account or
 * JavaScript: App Store enrollment needs a public company website.
 */
export function Landing() {
  return (
    <SitePage className={s.home}>
      <main>
        <section className={`${s.wrap} ${s.hero}`}>
          <div>
            <p className={s.where}>
              <PinIcon />
              Colorado ski areas
            </p>
            <h1 className={s.title}>Carpool to go skiing</h1>
            <p className={s.lede}>
              Find a seat to the mountains, or fill the empty ones in your car. Lift2Lift is for college students, so you sign up with your school
              email.
            </p>
            <div className={s.actions}>
              <Link href="/sign-up" className={s.primary}>
                Find a ride
              </Link>
              <Link href="/sign-in" className={s.textLink}>
                Log in to see your rides
              </Link>
            </div>
          </div>

          <div className={s.art}>
            <MountainArt />
            <div className={s.artCard}>
              <span>Have empty seats?</span>
              <Link href="/sign-up" className={s.artButton}>
                Post a ride
              </Link>
            </div>
          </div>
        </section>

        <section className={`${s.wrap} ${s.steps}`} aria-label="How it works">
          <div className={s.step}>
            <h2>Find a ride</h2>
            <p>Pick a mountain and a day, and see who&apos;s driving.</p>
          </div>
          <div className={s.step}>
            <h2>Offer a ride</h2>
            <p>Post your empty seats. Riders chip in for gas, within Colorado&apos;s carpool rules.</p>
          </div>
          <div className={s.step}>
            <h2>Ride with students</h2>
            <p>Everyone signs up with a .edu email, and drivers verify their license and insurance.</p>
          </div>
        </section>
      </main>
    </SitePage>
  );
}

function PinIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
    </svg>
  );
}

/** Night-blue sky, two mountain ranges with snow, and a chairlift in brand yellow. */
function MountainArt() {
  const chairs = [
    [150, 383],
    [255, 318],
    [360, 253],
    [465, 188],
  ];
  return (
    <svg viewBox="0 0 600 600" role="img" aria-label="Snowy mountains with a chairlift">
      <defs>
        <linearGradient id="l2l-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1427" />
          <stop offset="1" stopColor="#2c4a7a" />
        </linearGradient>
      </defs>
      <rect width="600" height="600" fill="url(#l2l-sky)" />
      <circle cx="470" cy="110" r="38" fill="#e8eef6" opacity="0.9" />
      <g fill="#e8eef6" opacity="0.7">
        <circle cx="90" cy="70" r="2" />
        <circle cx="200" cy="40" r="1.5" />
        <circle cx="300" cy="95" r="2" />
        <circle cx="380" cy="50" r="1.5" />
        <circle cx="560" cy="200" r="1.5" />
        <circle cx="40" cy="170" r="1.5" />
      </g>

      {/* Back range */}
      <path d="M0 360 L120 230 L190 290 L300 160 L410 280 L480 220 L600 320 L600 600 L0 600 Z" fill="#3b5683" />
      <path d="M300 160 L262 205 L285 198 L300 215 L318 196 L340 210 Z" fill="#dfe8f2" />
      <path d="M120 230 L98 254 L118 248 L132 260 L146 246 Z" fill="#dfe8f2" />
      <path d="M480 220 L460 240 L478 236 L492 246 L500 236 Z" fill="#dfe8f2" />

      {/* Front range */}
      <path d="M0 440 L140 320 L230 390 L360 270 L470 370 L600 300 L600 600 L0 600 Z" fill="#1b2c4b" />
      <path d="M360 270 L322 305 L346 300 L362 316 L380 298 L400 306 Z" fill="#e8eef6" />
      <path d="M140 320 L112 344 L136 338 L150 350 L168 336 Z" fill="#e8eef6" />

      {/* Snowy slope in front */}
      <path d="M0 520 Q300 430 600 500 L600 600 L0 600 Z" fill="#e8eef6" />

      {/* Chairlift */}
      <line x1="60" y1="440" x2="560" y2="130" stroke="#0b1427" strokeWidth="3" />
      {chairs.map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <line x1="0" y1="0" x2="0" y2="34" stroke="#0b1427" strokeWidth="3" />
          <rect x="-16" y="32" width="32" height="8" rx="3" fill="#ffc629" />
          <rect x="-16" y="18" width="5" height="20" rx="2" fill="#ffc629" />
        </g>
      ))}
      <rect x="52" y="430" width="16" height="110" fill="#0b1427" />
      <rect x="552" y="122" width="12" height="40" fill="#0b1427" />
    </svg>
  );
}
