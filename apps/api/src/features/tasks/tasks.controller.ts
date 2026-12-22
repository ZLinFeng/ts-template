import {
  CreateTaskSchema,
  TASKS_PATH,
  TaskListSchema,
  TaskSchema,
  UpdateTaskSchema,
  type CreateTaskInput,
  type UpdateTaskInput
} from "@best-ts/shared";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post
} from "@nestjs/common";
import { RouteSchema } from "@nestjs/platform-fastify";
import { TASK_STORE, type TaskStore } from "./store.ts";

@Controller(TASKS_PATH)
export class TasksController {
  constructor(@Inject(TASK_STORE) private readonly store: TaskStore) {}

  @Get()
  @RouteSchema({ response: { 200: TaskListSchema } })
  list() {
    return this.store.list();
  }

  @Post()
  @RouteSchema({ body: CreateTaskSchema, response: { 201: TaskSchema } })
  create(@Body() input: CreateTaskInput) {
    return this.store.create(input.title.trim());
  }

  @Patch(":id")
  @RouteSchema({ body: UpdateTaskSchema, response: { 200: TaskSchema } })
  update(@Param("id") id: string, @Body() input: UpdateTaskInput) {
    const task = this.store.setCompleted(id, input.completed);
    if (!task) {
      throw new NotFoundException({ message: "Task not found" });
    }
    return task;
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id") id: string) {
    if (!this.store.remove(id)) {
      throw new NotFoundException({ message: "Task not found" });
    }
  }
}
