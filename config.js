// Fill these two values from Supabase: Project Settings -> API
// The anon key is public by design - security comes from the RLS rules in supabase/schema.sql
var CONFIG = {
  SUPABASE_URL: "https://YOUR-PROJECT.supabase.co",
  SUPABASE_ANON_KEY: "YOUR-ANON-KEY",
  BUCKET: "bills",
  CATEGORIES: ["Fuel", "Fertilizer", "Pharmacy", "Food", "Transport", "Others"],
  PROJECTS: ["Project A", "Project B", "Project C"]
};
