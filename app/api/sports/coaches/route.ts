import { NextRequest } from "next/server";
import { createPersonnel, listPersonnel, updatePersonnel } from "@/lib/sports/personnel-directory";

export const GET = (request: NextRequest) => listPersonnel(request, "coaches");
export const POST = (request: NextRequest) => createPersonnel(request, "coaches");
export const PATCH = (request: NextRequest) => updatePersonnel(request, "coaches");
