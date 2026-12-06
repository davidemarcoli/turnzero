import { createCallerFactory, createTRPCRouter } from "./init";
import { availabilityRouter } from "./routers/availability";
import { groupRouter } from "./routers/group";
import { noteRouter } from "./routers/note";
import { sessionRouter } from "./routers/session";
import { userRouter } from "./routers/user";

export const appRouter = createTRPCRouter({
  user: userRouter,
  group: groupRouter,
  availability: availabilityRouter,
  session: sessionRouter,
  note: noteRouter,
});

export type AppRouter = typeof appRouter;
export const createCaller = createCallerFactory(appRouter);
