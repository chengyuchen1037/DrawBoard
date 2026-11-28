// A small re-statement of the JSON-Schema subset DeepSeek Harness accepts for tool schemas
// (type/oneOf/properties/required/additionalProperties/items/enum/const + description/title/default/examples).
// Used by the Host tests so a schema the Harness would reject fails here first.

const CONSTRAINTS = new Set([
  'type',
  'oneOf',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'const',
])
const ANNOTATIONS = new Set(['description', 'title', 'default', 'examples'])
const TYPES = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null']

/** @returns {string[]} violations (empty = supported) */
export function checkSupportedSchema(schema, path = 'schema', seen = new Set()) {
  const violations = []
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    return [`${path} must be a schema object`]
  }
  if (seen.has(schema)) return [`${path} is circular`]
  seen.add(schema)
  for (const key of Object.keys(schema)) {
    if (CONSTRAINTS.has(key) || ANNOTATIONS.has(key)) continue
    violations.push(`${path}.${key} is not a supported keyword`)
  }
  if ('description' in schema && typeof schema.description !== 'string') {
    violations.push(`${path}.description must be a string`)
  }
  const hasType = 'type' in schema
  const hasOneOf = 'oneOf' in schema
  if (hasType && hasOneOf) violations.push(`${path} cannot declare both type and oneOf`)
  if (hasOneOf) {
    if (!Array.isArray(schema.oneOf) || schema.oneOf.length < 2) {
      violations.push(`${path}.oneOf must be an array of at least two schemas`)
    } else {
      schema.oneOf.forEach((s, i) =>
        violations.push(...checkSupportedSchema(s, `${path}.oneOf[${i}]`, seen)),
      )
    }
    seen.delete(schema)
    return violations
  }
  if (!hasType) {
    seen.delete(schema)
    return violations
  }
  if (typeof schema.type !== 'string' || !TYPES.includes(schema.type)) {
    violations.push(`${path}.type must be one of ${TYPES.join('/')}`)
    seen.delete(schema)
    return violations
  }
  if (schema.type === 'object') {
    if ('additionalProperties' in schema && typeof schema.additionalProperties !== 'boolean') {
      violations.push(`${path}.additionalProperties must be a boolean`)
    }
    const properties = schema.properties ?? {}
    if (properties !== null && typeof properties === 'object') {
      for (const [key, value] of Object.entries(properties)) {
        violations.push(...checkSupportedSchema(value, `${path}.properties.${key}`, seen))
      }
    }
    if ('required' in schema) {
      if (!Array.isArray(schema.required) || schema.required.some((k) => typeof k !== 'string')) {
        violations.push(`${path}.required must be an array of strings`)
      } else {
        for (const key of schema.required) {
          if (!Object.hasOwn(properties, key)) {
            violations.push(`${path}.required names "${key}" which is not in properties`)
          }
        }
      }
    }
  } else if (schema.type === 'array') {
    if ('items' in schema)
      violations.push(...checkSupportedSchema(schema.items, `${path}.items`, seen))
  } else if ('enum' in schema) {
    if (!Array.isArray(schema.enum) || schema.enum.length === 0) {
      violations.push(`${path}.enum must be a non-empty array`)
    }
  }
  seen.delete(schema)
  return violations
}
