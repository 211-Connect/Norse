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
  ResourceIdsInternalControllerListIdsData,
  ResourceIdsInternalControllerListIdsParams,
} from "./data-contracts";
import { HttpClient, RequestParams } from "./http-client";

export class ResourceIdsInternal<
  SecurityDataType = unknown,
> extends HttpClient<SecurityDataType> {
  /**
   * @description One page of the tenant's service-at-location ids with when each one's content last changed, in ascending id order. Page with `nextCursor` until it is null.
   *
   * @tags Resource Ids (Internal)
   * @name ResourceIdsInternalControllerListIds
   * @summary List every resource id of the tenant, for the sitemap
   * @request GET:/internal/resources/ids
   * @secure
   */
  resourceIdsInternalControllerListIds = (
    query: ResourceIdsInternalControllerListIdsParams = {},
    params: RequestParams = {},
  ) =>
    this.request<ResourceIdsInternalControllerListIdsData, void>({
      path: `/internal/resources/ids`,
      method: "GET",
      query: query,
      secure: true,
      format: "json",
      ...params,
    });
}
