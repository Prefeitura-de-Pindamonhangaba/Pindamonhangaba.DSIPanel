import { notFound } from "next/navigation";
import {
  getPrincipal,
  requirePageAccess,
} from "@/modules/auth/controllers/access-controller";
import { canAccess } from "@/modules/auth/services/access-service";
import { getEnv } from "@/shared/lib/env";
import { readJson } from "@/shared/lib/security/read-json";
import { getReportService } from "../services/report-server";
import { ReportError, reportWindowFrom } from "../services/report-service";

const MAX_DOCUMENT_BYTES = 6 * 1024 * 1024;

function failure(error: unknown) {
  if (error instanceof ReportError) {
    const status = {
      forbidden: 403,
      invalid: 400,
      not_found: 404,
      conflict: 409,
    }[error.kind];
    return Response.json({ message: error.message }, { status });
  }
  console.error(JSON.stringify({ event: "reports.request_failed" }));
  return Response.json(
    { message: "Não foi possível concluir a operação. Tente novamente." },
    { status: 503 },
  );
}

async function actorOrResponse(request: Request) {
  const actor = await getPrincipal(request.headers);
  if (!actor)
    return {
      response: Response.json(
        { message: "Entre com sua conta institucional." },
        { status: 401 },
      ),
    } as const;
  if (request.headers.get("origin") !== new URL(getEnv().APP_URL).origin)
    return {
      response: Response.json(
        { message: "Origem não autorizada." },
        { status: 403 },
      ),
    } as const;
  return { actor } as const;
}

export async function reportsPageController() {
  const actor = await requirePageAccess("reports:read");
  const reports = await getReportService().list(actor);
  return {
    reports,
    userName: actor.name,
    canWrite: canAccess(actor, "reports:write"),
    defaults: reportWindowFrom({}),
  };
}

export async function reportEditorController(id: string) {
  const actor = await requirePageAccess("reports:read");
  try {
    const data = await getReportService().detail(actor, id);
    return { ...data, userName: actor.name };
  } catch (error) {
    if (error instanceof ReportError && error.kind === "not_found") notFound();
    throw error;
  }
}

export async function reportPrintController(id: string, version?: string) {
  const actor = await requirePageAccess("reports:read");
  const number = version ? Number(version) : undefined;
  try {
    return await getReportService().printable(
      actor,
      id,
      Number.isInteger(number) && number! > 0 ? number : undefined,
    );
  } catch (error) {
    if (error instanceof ReportError && error.kind === "not_found") notFound();
    throw error;
  }
}

export async function createReportController(request: Request) {
  try {
    const auth = await actorOrResponse(request);
    if ("response" in auth) return auth.response;
    let body: unknown;
    try {
      body = await readJson(request, 2048);
    } catch {
      return Response.json(
        { message: "Solicitação inválida." },
        { status: 400 },
      );
    }
    const input = (body ?? {}) as Record<string, unknown>;
    const created = await getReportService().create(auth.actor, {
      title: typeof input.title === "string" ? input.title : undefined,
      from: typeof input.from === "string" ? input.from : undefined,
      to: typeof input.to === "string" ? input.to : undefined,
      template: input.template === "blank" ? "blank" : "monthly",
    });
    return Response.json(created, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}

export async function mutateReportController(request: Request, id: string) {
  try {
    const auth = await actorOrResponse(request);
    if ("response" in auth) return auth.response;
    if (request.method === "DELETE") {
      await getReportService().remove(auth.actor, id);
      return Response.json({ removed: true });
    }
    if (request.method === "PATCH") {
      let body: unknown;
      try {
        body = await readJson(request, MAX_DOCUMENT_BYTES);
      } catch {
        return Response.json(
          { message: "Solicitação inválida ou documento muito grande." },
          { status: 400 },
        );
      }
      const input = (body ?? {}) as { title?: unknown; doc?: unknown };
      const result = await getReportService().save(auth.actor, id, {
        title: typeof input.title === "string" ? input.title : "",
        doc: input.doc,
      });
      return Response.json(result);
    }
    let body: { action?: string } = {};
    try {
      body = (await readJson(request, 1024)) as { action?: string };
    } catch {
      body = {};
    }
    if (body.action === "publish")
      return Response.json(await getReportService().publish(auth.actor, id));
    if (body.action === "duplicate")
      return Response.json(await getReportService().duplicate(auth.actor, id));
    return Response.json({ message: "Ação desconhecida." }, { status: 400 });
  } catch (error) {
    return failure(error);
  }
}
