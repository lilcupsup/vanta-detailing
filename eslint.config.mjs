import next from 'eslint-config-next/core-web-vitals'
import ts from 'eslint-config-next/typescript'
const rules = [
  ...next,
  ...ts,
  {
    ignores: [
      '.local/**',
      '.next/**',
      '.next-e2e/**',
      'src/generated/**',
      'next-env.d.ts',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  { rules: { '@next/next/no-img-element': 'off' } },
]
export default rules
