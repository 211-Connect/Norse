export enum ResourceComponentId {
  // Header section
  BADGES = 'badges',
  RESOURCE_NAME = 'resourceName',
  SERVICE_NAME = 'serviceName',
  LOCATION_NAME = 'locationName',
  LOCATION_NAME_SUBTITLE = 'locationNameSubtitle',
  ORGANIZATION_ALTERNATE_NAME = 'organizationAlternateName',
  ORGANIZATION_ALTERNATE_NAME_SUBTITLE = 'organizationAlternateNameSubtitle',

  // Main info
  ADDRESS = 'address',
  TRANSPORTATION = 'transportation',
  ACCESSIBILITY = 'accessibility',

  // Eligibility & Requirements
  ELIGIBILITY = 'eligibility',
  REQUIRED_DOCUMENTS = 'requiredDocuments',

  // Schedule
  HOURS = 'hours',

  // Contact
  CONTACTS = 'contacts',
  PHONE_NUMBERS = 'phoneNumbers',
  WEBSITE = 'website',
  ORGANIZATION_URL = 'organizationUrl',
  EMAIL = 'email',

  // Services & Details
  LANGUAGES = 'languages',
  INTERPRETATION_SERVICES = 'interpretationServices',
  APPLICATION_PROCESS = 'applicationProcess',
  FEES = 'fees',
  SERVICE_AREA = 'serviceArea',

  // Description & Categories
  DESCRIPTION = 'description',
  CATEGORIES = 'categories',
  /** Same taxonomies as CATEGORIES, as plain badges instead of search links. */
  CATEGORIES_PLAIN = 'categoriesPlain',
  LAST_ASSURED = 'lastAssured',
  ATTRIBUTION = 'attribution',

  // Map
  MAP = 'map',
  GET_DIRECTIONS = 'getDirections',

  // Organization
  ORGANIZATION = 'organization',
  ORGANIZATION_NAME = 'organizationName',
  ORGANIZATION_NAME_AND_ALTERNATE_NAME = 'organizationNameAndAlternateName',
  ORGANIZATION_NAME_AND_DESCRIPTION = 'organizationNameAndDescription',

  // Quality
  QUALITY = 'quality',

  // Alert
  ALERT = 'alert',

  // Complex sections (not using Datum)
  FACETS = 'facets',

  // Layout helpers
  SEPARATOR = 'separator',

  CUSTOM_ATTRIBUTE = 'customAttribute',
}
