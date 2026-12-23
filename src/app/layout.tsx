import '@fontsource-variable/manrope'
import '@fontsource-variable/noto-sans-armenian'
import '@fontsource/oswald/600.css'
import './style.css'
export const metadata = {
  title: 'VANTA — Detailing · Yerevan',
  description: 'VANTA Detailing • Երևան / Ереван / Yerevan',
}
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  )
}
