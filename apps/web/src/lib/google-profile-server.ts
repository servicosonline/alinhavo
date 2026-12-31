import "server-only";
import { LEGAL_VERSION } from "@/content/legal-version";
import { fetchGooglePhoto, GOOGLE_PROFILE_MARK, googleProfile } from "./google-profile";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Leva o nome e a foto do Google para o perfil, uma vez só e sem trocar o que a pessoa já preencheu.
 * Só depois do aceite da versão no ar: é nela que a política diz que o perfil é preenchido assim.
 * Nunca lança: o login e o aceite valem mesmo se isto falhar, e a próxima entrada tenta de novo.
 */
export async function importGoogleProfile(supabase: Client): Promise<void> {
  try {
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user || user.user_metadata?.[GOOGLE_PROFILE_MARK]) return;
    const google = googleProfile(user.identities);
    if (!google || !LEGAL_VERSION) return;

    const [accepted, current] = await Promise.all([
      supabase.from("legal_acceptances").select("version").eq("user_id", user.id).eq("version", LEGAL_VERSION).maybeSingle(),
      supabase.from("profiles").select("first_name, last_name, avatar_path").eq("user_id", user.id).maybeSingle(),
    ]);
    if (accepted.error || !accepted.data || current.error) return;

    const row: { user_id: string; first_name?: string; last_name?: string | null; avatar_path?: string } = { user_id: user.id };
    if (google.first && !current.data?.first_name && !current.data?.last_name) {
      row.first_name = google.first;
      row.last_name = google.last;
    }
    let photoFailed = false;
    if (google.photo && !current.data?.avatar_path) {
      const photo = await fetchGooglePhoto(google.photo);
      const path = photo && `${user.id}/google-${Date.now()}.${photo.ext}`;
      const sent = photo && path ? await supabase.storage.from("avatars").upload(path, photo.bytes, { contentType: photo.mime }) : null;
      if (path && sent && !sent.error) row.avatar_path = path;
      else photoFailed = true;
    }
    if (row.first_name || row.avatar_path) {
      const { error } = await supabase.from("profiles").upsert(row, { onConflict: "user_id" });
      if (error) {
        if (row.avatar_path) await supabase.storage.from("avatars").remove([row.avatar_path]);
        console.error("[google] perfil não preenchido:", error.code);
        return;
      }
    }
    if (photoFailed) return console.error("[google] foto não trazida");
    const { error } = await supabase.auth.updateUser({ data: { [GOOGLE_PROFILE_MARK]: true } });
    if (error) console.error("[google] marca não guardada:", error.code);
  } catch {
    console.error("[google] perfil não preenchido");
  }
}
