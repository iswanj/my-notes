import { connection } from "next/server";
import { FactoryBoard } from "@/components/factory/board";
import { requireAuthorizedSession } from "@/lib/auth/session";
import { loadBoard } from "@/lib/factory/board";

export const instant = false;

export default async function FactoryPage() {
  await connection();
  await requireAuthorizedSession();

  const board = await loadBoard();
  return <FactoryBoard cards={board.cards} repo={board.repo} error={board.error} />;
}