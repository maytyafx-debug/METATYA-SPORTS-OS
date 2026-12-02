import { NextRequest } from "next/server";
import { createPersonnel, listPersonnel, updatePersonnel } from "@/lib/sports/personnel-directory";

export const GET = (request: NextRequest) => listPersonnel(request, "referees");
export const POST = (request: NextRequest) => createPersonnel(request, "referees");
export const PATCH = (request: NextRequest) => updatePersonnel(request, "referees");
