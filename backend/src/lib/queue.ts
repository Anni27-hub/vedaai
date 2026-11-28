import { ConnectionOptions, Queue } from 'bullmq'

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379'
const parsedRedisUrl = new URL(REDIS_URL)

export const redisConnection: ConnectionOptions = {
  host: parsedRedisUrl.hostname,
  port: Number(parsedRedisUrl.port || 6379),
  username: parsedRedisUrl.username ? decodeURIComponent(parsedRedisUrl.username) : undefined,
  password: parsedRedisUrl.password ? decodeURIComponent(parsedRedisUrl.password) : undefined,
  db: Number(parsedRedisUrl.pathname.slice(1) || 0),
  maxRetriesPerRequest: null,
  ...(parsedRedisUrl.protocol === 'rediss:' ? { tls: {} } : {}),
}

// Queue name
export const QUEUE_NAME = 'question-generation' //Important for Interview: This is the name of the queue that will be used to add jobs. It should be unique and descriptive.

// The main queue (used in API to add jobs)
export const questionQueue = new Queue(QUEUE_NAME, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },//This controls how long BullMQ waits before retrying. its 2 seconds
    removeOnComplete: 100,//This controls what happens to successful jobs after completion. retention limit is 100
    removeOnFail: 50,//Keep up to 50 failed jobs instead of allowing failed-job records to accumulate indefinitely.
  },
})

questionQueue.on('error', (err) => {
  console.error('[Redis Queue Error]:', err.message)
})

export type GenerationJobData = {
  assignmentId: string
  institutionName: string
  courseName: string
  examTitle?: string
  questionTypes: { type: string; count: number; marks: number }[]
  additionalInstructions: string
  fileName?: string
}
