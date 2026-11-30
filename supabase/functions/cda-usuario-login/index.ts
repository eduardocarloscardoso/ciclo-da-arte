// Edge Function: cda-usuario-login (30/11/2026)
// Mantém a conta de login (Supabase Auth) igual à ficha do Credenciamento.
//   acao "salvar":  cria a conta (se não existir) ou atualiza e-mail/senha da conta existente.
//   acao "remover": apaga a conta de login quando o usuário é removido do Credenciamento.
// Só administradores (equipe.is_admin) podem chamar. A senha nunca é gravada na tabela equipe.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, obj: unknown) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") || SERVICE;
const adminHeaders = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" };
const normEmail = (v: unknown) => String(v ?? "").trim().toLowerCase();
const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

async function emailDoChamador(req: Request): Promise<string | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const u = await fetch(`${URL_SB}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
  if (!u.ok) return null;
  return normEmail((await u.json())?.email) || null;
}

async function ehAdmin(email: string): Promise<boolean> {
  const r = await fetch(`${URL_SB}/rest/v1/equipe?select=is_admin&email=eq.${encodeURIComponent(email)}`, { headers: adminHeaders });
  const rows = r.ok ? await r.json() : [];
  return Array.isArray(rows) && rows.some((x: { is_admin?: boolean }) => x.is_admin === true);
}

async function contaPorEmail(email: string): Promise<{ id: string; email: string } | null> {
  if (!email) return null;
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(`${URL_SB}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: adminHeaders });
    if (!r.ok) throw new Error("Não foi possível consultar as contas de login.");
    const users = (await r.json())?.users || [];
    const achou = users.find((u: { email?: string }) => normEmail(u.email) === email);
    if (achou) return { id: achou.id, email: normEmail(achou.email) };
    if (users.length < 200) break;
  }
  return null;
}

async function erroGoTrue(r: Response, padrao: string): Promise<string> {
  try {
    const b = await r.json();
    const m = String(b?.msg || b?.message || b?.error_description || b?.error || "");
    if (/already|registered|exists/i.test(m)) return "Já existe uma conta de login com esse e-mail.";
    if (/password/i.test(m)) return "Senha recusada: use pelo menos 6 caracteres.";
    return m || padrao;
  } catch { return padrao; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "Método não permitido" });
  try {
    const chamador = await emailDoChamador(req);
    if (!chamador) return json(401, { error: "Faça login no sistema." });
    if (!(await ehAdmin(chamador))) return json(403, { error: "Só administradores podem alterar contas de login." });

    const b = await req.json().catch(() => ({}));
    const acao = String(b.acao || "");
    const email = normEmail(b.email);
    const emailAnterior = normEmail(b.email_anterior);
    const senha = String(b.senha ?? "");

    if (acao === "remover") {
      if (!email) return json(200, { ok: true, removido: false });
      if (email === chamador) return json(400, { error: "Você não pode remover o seu próprio login." });
      if (await ehAdmin(email)) return json(400, { error: "Não é possível remover o login de um administrador." });
      const conta = await contaPorEmail(email);
      if (!conta) return json(200, { ok: true, removido: false });
      const r = await fetch(`${URL_SB}/auth/v1/admin/users/${conta.id}`, { method: "DELETE", headers: adminHeaders });
      if (!r.ok) return json(400, { error: await erroGoTrue(r, "Não foi possível remover a conta de login.") });
      return json(200, { ok: true, removido: true });
    }

    if (acao !== "salvar") return json(400, { error: "Ação inválida." });
    if (!emailValido(email)) return json(400, { error: "E-mail inválido." });
    if (senha && senha.length < 6) return json(400, { error: "A senha precisa ter pelo menos 6 caracteres." });

    const atual = (emailAnterior && (await contaPorEmail(emailAnterior))) || (await contaPorEmail(email));
    if (!atual) {
      if (!senha) return json(400, { error: "Este usuário ainda não tem login: informe uma senha para criá-lo." });
      const r = await fetch(`${URL_SB}/auth/v1/admin/users`, {
        method: "POST", headers: adminHeaders,
        body: JSON.stringify({ email, password: senha, email_confirm: true }),
      });
      if (!r.ok) return json(400, { error: await erroGoTrue(r, "Não foi possível criar a conta de login.") });
      return json(200, { ok: true, criado: true });
    }

    const mudancas: Record<string, unknown> = {};
    if (atual.email !== email) {
      if (await contaPorEmail(email)) return json(400, { error: "Já existe uma conta de login com esse e-mail." });
      mudancas.email = email; mudancas.email_confirm = true;
    }
    if (senha) mudancas.password = senha;
    if (!Object.keys(mudancas).length) return json(200, { ok: true, alterado: false });
    const r = await fetch(`${URL_SB}/auth/v1/admin/users/${atual.id}`, {
      method: "PUT", headers: adminHeaders, body: JSON.stringify(mudancas),
    });
    if (!r.ok) return json(400, { error: await erroGoTrue(r, "Não foi possível atualizar a conta de login.") });
    return json(200, { ok: true, alterado: true });
  } catch (e) {
    return json(500, { error: (e as Error)?.message || "Erro inesperado." });
  }
});
