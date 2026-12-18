/* eslint-disable */
/* tslint:disable */
// @ts-nocheck
/*
 * ---------------------------------------------------------------
 * ## THIS FILE WAS GENERATED VIA SWAGGER-TYPESCRIPT-API        ##
 * ##                                                           ##
 * ## AUTHOR: acacode                                           ##
 * ## SOURCE: https://github.com/acacode/swagger-typescript-api ##
 * ---------------------------------------------------------------
 */

import {
  GuidePreviewRequestDto,
  PrintableGuidePublicControllerPreviewData,
  PrintableGuidePublicControllerPreviewParams,
} from "./data-contracts";
import { HttpClient, RequestParams } from "./http-client";

export class PrintableGuidesPublic<
  SecurityDataType = unknown,
> extends HttpClient<SecurityDataType> {
  /**
   * @description Runs every source of every section as a search in the area and returns each section’s resources: sources in order, relevance order within each, at most maxResources, and, with removeDuplicates, a resource only in the first section that has it. Public; the tenant decides the data and the area-match settings.
   *
   * @tags Printable Guides (Public)
   * @name PrintableGuidePublicControllerPreview
   * @summary Resolve a printable guide for an area
   * @request POST:/printable-guides/public/preview
   */
  printableGuidePublicControllerPreview = (
    query: PrintableGuidePublicControllerPreviewParams = {},
    data: GuidePreviewRequestDto,
    params: RequestParams = {},
  ) =>
    this.request<PrintableGuidePublicControllerPreviewData, any>({
      path: `/printable-guides/public/preview`,
      method: "POST",
      query: query,
      body: data,
      type: "application/json",
      format: "json",
      ...params,
    });
}
