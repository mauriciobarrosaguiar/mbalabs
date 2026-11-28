import {z} from "zod";
const nonnegative=z.number().finite().nonnegative();
export const localStatusSchema=z.object({
 kind:z.literal("geomap-local-status"),schemaVersion:z.literal(1),
 deviceId:z.uuid().optional(),cpuPercent:z.number().min(0).max(100).nullable().optional(),
 agentVersion:z.string().min(1).max(40),hostname:z.string().min(1).max(255),
 observedAt:z.iso.datetime(),cpuLogical:z.number().int().min(1).max(4096).nullable(),
 memory:z.object({TotalVisibleMemorySize:nonnegative,FreePhysicalMemory:nonnegative}).nullable(),
 diskFreeBytes:nonnegative,diskTotalBytes:nonnegative,localOnly:z.literal(true),
 node:z.object({engine:z.string().max(40),engineVersion:z.string().max(40),version:z.string().max(40),
 totalMemory:nonnegative,availableMemory:nonnegative,taskQueueCount:nonnegative.int(),maxParallelTasks:nonnegative.int()})
});
export type LocalStatus=z.infer<typeof localStatusSchema>;
