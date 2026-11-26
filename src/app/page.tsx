import { redirect } from "next/navigation";

// The staff app has no public home page. /login forwards to /dashboard when
// the user is already signed in.
export default function Home() {
  redirect("/login");
}
