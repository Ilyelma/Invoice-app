import { body, route } from "@/server/api";
import { deleteTodo, updateTodo } from "@/server/todos";

export const PUT = route<{ id: string }>("EDITOR", async ({ req, params }) => updateTodo(params.id, await body(req)));
export const DELETE = route<{ id: string }>("EDITOR", async ({ params }) => deleteTodo(params.id));
