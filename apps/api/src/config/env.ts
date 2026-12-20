import { z } from 'zod';

/**
 * Environment variables, validated once at startup. The API refuses to boot with an
 * invalid environment instead of failing later in a confusing way (PROJECT_CONTEXT §14).
 */
const DEV_GEOCODER_USER_AGENT = 'EVShare/0.1 (development build)';

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgresql:// URL' }),
    /** Comma-separated list of browser origins allowed by CORS. */
    WEB_ORIGIN: z
      .string()
      .default('http://localhost:5173')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url()).min(1)),

    /** HS256 signing secret for access tokens: at least 32 characters of randomness. */
    JWT_ACCESS_SECRET: z
      .string({
        error:
          "is required (generate one with: node -e \"console.log(require('crypto').randomBytes(48).toString('base64url'))\")",
      })
      .min(32, 'must be at least 32 characters'),
    ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    /** bcrypt work factor. Tests use a low value for speed; production requires ≥ 12 (ADR-07). */
    BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
    /**
     * SameSite for the refresh cookie. `lax` when web and API share a site (default);
     * `none` only if they are deployed on different sites (requires HTTPS).
     */
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    /**
     * Folder for uploaded charger photos when they are stored on local disk (development).
     * Relative paths are resolved from the API's working directory. Kept out of git.
     */
    UPLOAD_DIR: z.string().trim().min(1).default('uploads'),
    /** Vercel Blob token (set by Vercel when a Blob store is connected): photos go there. */
    BLOB_READ_WRITE_TOKEN: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().trim().min(20).optional(),
    ),
    /**
     * Identifies EV Share to the Nominatim geocoder (its usage policy requires an app name and,
     * in production, a contact such as a project URL). Never a personal email in code.
     */
    GEOCODER_USER_AGENT: z.string().trim().min(5).default(DEV_GEOCODER_USER_AGENT),
    GEOCODER_URL: z.url().default('https://nominatim.openstreetmap.org'),
    /**
     * ChargeMate's AI provider (Google Gemini). Without a key the API runs normally and the
     * assistant answers 503. Secret: only in apps/api/.env, never in code, logs or commits.
     */
    GEMINI_API_KEY: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().trim().min(20, 'looks too short for a Gemini API key').optional(),
    ),
    /** A fast model; Flash-Lite has the largest free daily quota. */
    GEMINI_MODEL: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9.-]*$/, 'must be a Gemini model id such as gemini-3.5-flash-lite')
      .default('gemini-3.5-flash-lite'),
    /**
     * Proxy hops in front of the API whose X-Forwarded-For is trusted (Express "trust proxy").
     * 0 locally; 1 on Vercel, whose edge sets the client address, so rate limits count per visitor.
     */
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    /** Set to "false" to disable rate limiting (automated tests only). */
    RATE_LIMIT_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (env.BCRYPT_COST < 12) {
        ctx.addIssue({
          code: 'custom',
          path: ['BCRYPT_COST'],
          message: 'must be at least 12 in production',
        });
      }
      if (env.GEOCODER_USER_AGENT === DEV_GEOCODER_USER_AGENT) {
        ctx.addIssue({
          code: 'custom',
          path: ['GEOCODER_USER_AGENT'],
          message: 'must name the deployment and a contact URL in production',
        });
      }
      if (!env.BLOB_READ_WRITE_TOKEN) {
        ctx.addIssue({
          code: 'custom',
          path: ['BLOB_READ_WRITE_TOKEN'],
          message: 'is required in production: serverless disks do not keep photos',
        });
      }
      if (!env.RATE_LIMIT_ENABLED) {
        ctx.addIssue({
          code: 'custom',
          path: ['RATE_LIMIT_ENABLED'],
          message: 'cannot be disabled in production',
        });
      }
    }
  });

export type Env = z.infer<typeof EnvSchema>;

/** Parses an environment object. Exported separately so it can be unit-tested. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    // prettifyError lists paths and messages only, never the (possibly secret) values.
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export const env: Env = parseEnv(process.env);
