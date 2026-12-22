'use server';

import { getSignedInPayload } from '@/payload/utilities/getSignedInPayload';

/**
 * English topic and suggestion names by row id, shown next to the translated
 * fields. A Server Action, so callable by any client: empty without a
 * signed-in Payload user, and read with that user's access rules.
 */
export async function getEnglishData(
  resourceDirectoryId: string,
): Promise<Record<string, string>> {
  const signedIn = await getSignedInPayload();
  if (!signedIn) return {};
  const { payload, user } = signedIn;

  const resourceDirectory = await payload.findByID({
    collection: 'resource-directories',
    id: resourceDirectoryId,
    locale: 'en',
    depth: 0,
    select: { topics: true, suggestions: true },
    overrideAccess: false,
    // `null` instead of an error for a document this user may not read.
    disableErrors: true,
    user,
  });

  if (!resourceDirectory) {
    return {};
  }

  if (!resourceDirectory) return {};

  const englishMap: Record<string, string> = {};

  const topics = resourceDirectory.topics?.list || [];
  topics.forEach((topic) => {
    if (topic.id && topic.name) {
      englishMap[topic.id] = topic.name;
    }

    topic.subtopics?.forEach((subtopic) => {
      if (subtopic.id && subtopic.name) {
        englishMap[subtopic.id] = subtopic.name;
      }
    });
  });

  const suggestions = resourceDirectory.suggestions || [];
  suggestions.forEach((suggestion) => {
    if (suggestion.id && suggestion.value) {
      englishMap[suggestion.id] = suggestion.value;
    }
  });

  return englishMap;
}
