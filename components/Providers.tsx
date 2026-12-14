 "use client";
import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";
type Ctx={session:Session|null;profile:any;loading:boolean;refresh:()=>Promise<void>};
const AuthContext=createContext<Ctx>({session:null,profile:null,loading:true,refresh:async()=>{}});
export function Providers({children}:{children:React.ReactNode}){
 const [session,setSession]=useState<Session|null>(null),[profile,setProfile]=useState<any>(null),[loading,setLoading]=useState(true);
 const refresh=async()=>{const {data}=await supabase.auth.getSession();setSession(data.session);if(data.session){const {data:p}=await supabase.from("profiles").select("*").eq("id",data.session.user.id).single();setProfile(p)}else setProfile(null);setLoading(false)};
 useEffect(()=>{refresh();const {data:{subscription}}=supabase.auth.onAuthStateChange(()=>{refresh()});return()=>subscription.unsubscribe()},[]);
 return <AuthContext.Provider value={{session,profile,loading,refresh}}>{children}</AuthContext.Provider>
}
export const useAuth=()=>useContext(AuthContext);
