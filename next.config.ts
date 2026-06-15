import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  // 상위 폴더의 stray package-lock.json 때문에 워크스페이스 루트가 상위로 잡히는 것 방지
  // → standalone 번들을 프로젝트 폴더 기준 평탄 구조로 생성
  outputFileTracingRoot: import.meta.dirname,
  serverExternalPackages: [
    '@prisma/client',
    '@prisma/adapter-libsql',
    '@libsql/client',
  ],
  // 런타임 필요 Prisma 패키지만 명시 포함 (includes가 excludes보다 우선하므로 열거 방식).
  // 제외: @prisma/studio-core(37MB)·engines(21MB)·dev(14MB)·fetch-engine(2MB) = 런타임 불필요
  outputFileTracingIncludes: {
    '/api/**': [
      './node_modules/.prisma/**/*',
      './node_modules/@prisma/client/**/*',
      './node_modules/@prisma/adapter-libsql/**/*',
      './node_modules/@prisma/driver-adapter-utils/**/*',
      './node_modules/@prisma/client-runtime-utils/**/*',
      './node_modules/@prisma/query-plan-executor/**/*',
      './node_modules/@prisma/get-platform/**/*',
      './node_modules/@prisma/streams-local/**/*',
      './node_modules/@prisma/config/**/*',
      './node_modules/@prisma/debug/**/*',
      './node_modules/@prisma/engines-version/**/*',
      './node_modules/@libsql/**/*',
      './node_modules/libsql/**/*',
      './prisma/schema.prisma',
    ],
  },
};

export default nextConfig;
