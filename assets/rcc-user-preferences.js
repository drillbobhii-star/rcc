/* Private, account-scoped preferences shared by language and appearance controls. */
(() => {
  'use strict';
  const TABLE = 'rcc_user_preferences';
  let writeQueue = Promise.resolve();

  async function getClientAndUser() {
    if (!window.rccSupabaseReady) return {supabase:null,user:null};
    const supabase = await window.rccSupabaseReady;
    // Avoid getUser() when signed out: Supabase throws AuthSessionMissingError
    // instead of returning a null user when no local session exists.
    const {data:sessionData,error:sessionError} = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData?.session) return {supabase,user:null};
    const {data,error} = await supabase.auth.getUser();
    if (error) throw error;
    return {supabase,user:data?.user||null};
  }

  async function load() {
    const {supabase,user} = await getClientAndUser();
    if (!user) return {user:null,preferences:null};
    const {data,error} = await supabase.from(TABLE)
      .select('preferred_language,appearance')
      .eq('user_id',user.id)
      .maybeSingle();
    if (error) throw error;
    return {user,preferences:data||null};
  }

  function save(patch) {
    const operation = writeQueue.then(async () => {
      const {supabase,user} = await getClientAndUser();
      if (!user) return {saved:false,reason:'not-signed-in'};
      const {data,error:readError} = await supabase.from(TABLE)
        .select('preferred_language,appearance')
        .eq('user_id',user.id)
        .maybeSingle();
      if (readError) throw readError;
      const current = data||{};
      const next = {
        user_id:user.id,
        preferred_language:patch.preferred_language ?? current.preferred_language ?? 'es',
        appearance:patch.appearance ?? current.appearance ?? {},
        updated_at:new Date().toISOString()
      };
      const {error} = await supabase.from(TABLE).upsert(next,{onConflict:'user_id'});
      if (error) throw error;
      return {saved:true,user};
    });
    writeQueue = operation.catch(() => {});
    return operation;
  }

  window.RCCUserPreferences = Object.freeze({load,save});
})();
