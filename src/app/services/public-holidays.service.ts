import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AvailableCountriesResponse, PublicHolidaysResponse } from '../interfaces';

const API_URL: string = 'https://date.nager.at/api/v3';

@Injectable({
  providedIn: 'root',
})
export class PublicHolidaysService {
  constructor(private readonly _httpClient: HttpClient) {}

  public getPublicHolidays$(year: number, countryCode: string): Observable<PublicHolidaysResponse> {
    const url: string = `${API_URL}/publicholidays/${year}/${countryCode}`;

    return this._httpClient.get<PublicHolidaysResponse>(url);
  }

  public getAvailableCountries$(): Observable<AvailableCountriesResponse> {
    return this._httpClient.get<AvailableCountriesResponse>(`${API_URL}/AvailableCountries`);
  }
}
