import { redirect } from "next/navigation";

/** Die Serverliste steht auf der Startseite. */
export default function ServersPage(): never {
  redirect("/");
}
