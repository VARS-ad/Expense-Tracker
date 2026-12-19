// Fill these two values from Supabase: Project Settings -> API
// The anon key is public by design - security comes from the RLS rules in supabase/schema.sql
var CONFIG = {
  SUPABASE_URL: "https://alaglfaqaekxjskafczw.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFsYWdsZmFxYWVreGpza2FmY3p3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2MzU2MDIsImV4cCI6MjExMzIxMTYwMn0.VL32IM9JpjWfttVWyLjSzVNhLgTnbljZESDD6xlTmE4",
  BUCKET: "bills",
  CATEGORIES: ["Fuel", "Fertilizer", "Pharmacy", "Food", "Transport", "Others"],
  PROJECTS: ["Project A", "Project B", "Project C"]
};
