import { connection } from "next/server";
import { redirect } from "next/navigation";
import { FactoryBoard } from "@/components/factory/board";
import { isDashboardAuthorized } from "@/lib/factory/auth";
import { loadBoard } from "@/lib/factory/board";

export const instant = false;

export default async function FactoryPage() {
  await connection();

  if (!(await isDashboardAuthorized())) {
    redirect("/factory/login");
  }

  const board = await loadBoard();
  return <FactoryBoard cards={board.cards} repo={board.repo} error={board.error} />;
}
