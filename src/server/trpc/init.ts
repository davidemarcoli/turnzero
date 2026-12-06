import "server-only";
import { initTRPC, TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import superjson from "superjson";
import { z, ZodError } from "zod";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { groupMember, type Role } from "@/server/db/schema";

export async function createTRPCContext(opts: { headers: Headers }) {
  const session = await auth.api.getSession({ headers: opts.headers });
  return { db, session, headers: opts.headers };
}
export type TRPCContext = Awaited<ReturnType<typeof createTRPCContext>>;

const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError: error.cause instanceof ZodError ? z.flattenError(error.cause) : null,
      },
    };
  },
});

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED" });
  return next({ ctx: { ...ctx, session: ctx.session, user: ctx.session.user } });
});

const ROLE_RANK: Record<Role, number> = { MEMBER: 0, ADMIN: 1, OWNER: 2 };
export const hasRole = (role: Role, min: Role) => ROLE_RANK[role] >= ROLE_RANK[min];

/** Requires `groupId` in the input and an existing membership with at least `min` role. */
const groupProcedure = (min: Role) =>
  protectedProcedure.input(z.object({ groupId: z.string() })).use(async ({ ctx, input, next }) => {
    const membership = await ctx.db.query.groupMember.findFirst({
      where: and(eq(groupMember.groupId, input.groupId), eq(groupMember.userId, ctx.user.id)),
    });
    if (!membership) throw new TRPCError({ code: "NOT_FOUND" });
    if (!hasRole(membership.role, min)) throw new TRPCError({ code: "FORBIDDEN" });
    return next({ ctx: { ...ctx, membership } });
  });

export const groupMemberProcedure = groupProcedure("MEMBER");
export const groupAdminProcedure = groupProcedure("ADMIN");
