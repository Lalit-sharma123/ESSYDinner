package com.example.data.remote.dto

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass

@JsonClass(generateAdapter = true)
data class ApiResponse<T>(
    @field:Json(name = "status") val status: String,
    @field:Json(name = "message") val message: String?,
    @field:Json(name = "data") val data: T?
)

@JsonClass(generateAdapter = true)
data class RestaurantDto(
    @field:Json(name = "id") val id: String,
    @field:Json(name = "name") val name: String,
    @field:Json(name = "cuisineType") val cuisine: String,
    @field:Json(name = "rating") val rating: Float = 0f,
    @field:Json(name = "reviewCount") val reviewCount: Int = 0,
    @field:Json(name = "priceRange") val priceRange: String = "$$",
    @field:Json(name = "area") val area: String,
    @field:Json(name = "address") val address: String,
    @field:Json(name = "heroImageUrl") val imageUrl: String = "",
    @field:Json(name = "city") val city: String = "",
    @field:Json(name = "tagline") val tagline: String = ""
)

@JsonClass(generateAdapter = true)
data class MenuItemDto(
    @field:Json(name = "id") val id: String,
    @field:Json(name = "restaurantId") val restaurantId: String,
    @field:Json(name = "name") val name: String,
    @field:Json(name = "description") val description: String,
    @field:Json(name = "category") val category: String,
    @field:Json(name = "price") val price: Double,
    @field:Json(name = "isVeg") val isVeg: Boolean = false,
    @field:Json(name = "isChefSpecial") val isChefSpecial: Boolean = false
)

@JsonClass(generateAdapter = true)
data class OfferDto(
    @field:Json(name = "id") val id: String,
    @field:Json(name = "restaurantId") val restaurantId: String,
    @field:Json(name = "title") val title: String,
    @field:Json(name = "offerType") val offerType: String = "PERCENTAGE",
    @field:Json(name = "discountPercent") val discountPercent: Int = 0,
    @field:Json(name = "maxDiscountAmount") val maxDiscountAmount: Double = 0.0,
    @field:Json(name = "minBillAmount") val minBillAmount: Double = 0.0,
    @field:Json(name = "validDays") val validDays: String = "Mon-Sun",
    @field:Json(name = "validTimes") val validTimes: String = "",
    @field:Json(name = "terms") val terms: String = ""
)

@JsonClass(generateAdapter = true)
data class BookingRequestDto(
    @field:Json(name = "restaurantId") val restaurantId: String,
    @field:Json(name = "partySize") val guestCount: Int,
    @field:Json(name = "bookingDate") val bookingDate: String,
    @field:Json(name = "timeSlot") val bookingTimeSlot: String,
    @field:Json(name = "seatingArea") val seatingPref: String
)

@JsonClass(generateAdapter = true)
data class BookingResponseDto(
    @field:Json(name = "id") val bookingId: String,
    @field:Json(name = "bookingCode") val bookingCode: String,
    @field:Json(name = "status") val status: String,
    @field:Json(name = "qrCodePayload") val qrCodePayload: String = ""
)
