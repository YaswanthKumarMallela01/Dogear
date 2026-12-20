import { handleAuthRequest, type ServerAuthEnv } from '../../_lib/amygdalaHandler.ts';

interface PagesFunctionContext {
  request: Request;
  env: ServerAuthEnv;
}

export const onRequest = async (context: PagesFunctionContext): Promise<Response> => {
  return handleAuthRequest(context.request, context.env);
};
