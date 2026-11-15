import type { Task } from '../types'
import { systemDesign } from './systemDesign'
import { networking } from './networking'
import { distributed } from './distributed'
import { data } from './data'
import { reliability } from './reliability'
import { craft } from './craft'

export const TASKS: Task[] = [...systemDesign, ...networking, ...distributed, ...data, ...reliability, ...craft]
