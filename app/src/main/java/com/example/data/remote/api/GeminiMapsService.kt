package com.example.data.remote.api

import com.example.BuildConfig
import com.example.data.remote.NetworkClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

data class GroundingPlace(
    val title: String,
    val address: String? = null,
    val rating: Double? = null,
    val uri: String? = null,
    val reviewCount: Int? = null
)

data class MapsGroundedResponse(
    val answerText: String,
    val places: List<GroundingPlace> = emptyList(),
    val searchQueries: List<String> = emptyList(),
    val isGrounded: Boolean = true
)

object GeminiMapsService {

    /**
     * Executes a Google Maps grounded AI search using gemini-3.5-flash
     * with the `googleMaps` grounding tool attached.
     */
    suspend fun queryMapsGroundedConcierge(
        userPrompt: String,
        currentLocation: String = "New York, NY"
    ): MapsGroundedResponse = withContext(Dispatchers.IO) {
        val apiKey = BuildConfig.GEMINI_API_KEY
        
        // Check if API key is invalid or placeholder
        if (apiKey.isBlank() || apiKey == "MY_GEMINI_API_KEY") {
            return@withContext MapsGroundedResponse(
                answerText = "Google Maps grounding is unavailable because GEMINI_API_KEY is not configured. Configure GEMINI_API_KEY in AI Studio Secrets or use Standard DB search for $currentLocation.",
                places = emptyList(),
                searchQueries = emptyList(),
                isGrounded = false
            )
        }

        try {
            val url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent"

            val jsonBody = JSONObject().apply {
                put("contents", JSONArray().apply {
                    put(JSONObject().apply {
                        put("role", "user")
                        put("parts", JSONArray().apply {
                            put(JSONObject().apply {
                                put("text", "You are an expert restaurant concierge and dining guide powered by Google Maps grounding. Current user location context: $currentLocation. Provide clear, helpful, well-structured dining recommendations with operating hours, ratings, key features, and addresses based on live Google Maps data for this prompt: $userPrompt")
                            })
                        })
                    })
                })
                put("tools", JSONArray().apply {
                    put(JSONObject().apply {
                        put("googleMaps", JSONObject())
                    })
                })
            }

            val request = Request.Builder()
                .url(url)
                .addHeader("x-goog-api-key", apiKey)
                .post(jsonBody.toString().toRequestBody("application/json".toMediaType()))
                .build()

            val (isSuccessful, httpCode, responseString) = NetworkClient.okHttpClient.newCall(request).execute().use { response ->
                Triple(response.isSuccessful, response.code, response.body?.string() ?: "")
            }

            if (!isSuccessful || responseString.isEmpty()) {
                return@withContext MapsGroundedResponse(
                    answerText = "Unable to reach Google Maps grounding service (HTTP $httpCode). Please try Standard DB search for $currentLocation.",
                    places = emptyList(),
                    searchQueries = emptyList(),
                    isGrounded = false
                )
            }

            val rootJson = JSONObject(responseString)
            val candidates = rootJson.optJSONArray("candidates")
            val firstCandidate = candidates?.optJSONObject(0)
            val content = firstCandidate?.optJSONObject("content")
            val parts = content?.optJSONArray("parts")

            val textBuilder = StringBuilder()
            if (parts != null) {
                for (i in 0 until parts.length()) {
                    val part = parts.getJSONObject(i)
                    if (part.has("text")) {
                        textBuilder.append(part.getString("text"))
                    }
                }
            }

            val extractedPlaces = mutableListOf<GroundingPlace>()
            val searchQueries = mutableListOf<String>()

            val groundingMetadata = firstCandidate?.optJSONObject("groundingMetadata")
            if (groundingMetadata != null) {
                val groundingChunks = groundingMetadata.optJSONArray("groundingChunks")
                if (groundingChunks != null) {
                    for (i in 0 until groundingChunks.length()) {
                        val chunk = groundingChunks.getJSONObject(i)
                        val maps = chunk.optJSONObject("maps")
                        val web = chunk.optJSONObject("web")

                        val title = maps?.optString("title") ?: web?.optString("title") ?: continue
                        val uri = maps?.optString("uri") ?: web?.optString("uri")
                        val address = maps?.optString("address")
                        val rating = if (maps?.has("rating") == true) maps.optDouble("rating") else null

                        extractedPlaces.add(
                            GroundingPlace(
                                title = title,
                                address = address,
                                rating = rating,
                                uri = uri
                            )
                        )
                    }
                }

                val queries = groundingMetadata.optJSONArray("webSearchQueries")
                if (queries != null) {
                    for (i in 0 until queries.length()) {
                        searchQueries.add(queries.getString(i))
                    }
                }
            }

            val answerText = textBuilder.toString().ifEmpty { "Grounded Google Maps analysis completed." }
            MapsGroundedResponse(
                answerText = answerText,
                places = extractedPlaces,
                searchQueries = searchQueries,
                isGrounded = true
            )
        } catch (e: Exception) {
            MapsGroundedResponse(
                answerText = "Network error during Google Maps grounding lookup (${e.localizedMessage ?: "Connection error"}). Showing default recommendations for $currentLocation.",
                places = emptyList(),
                searchQueries = emptyList(),
                isGrounded = false
            )
        }
    }

    /**
     * Fetch live location & neighborhood insights for a specific restaurant address using Google Maps Grounding
     */
    suspend fun getRestaurantNeighborhoodInsights(
        restaurantName: String,
        address: String,
        city: String
    ): MapsGroundedResponse = withContext(Dispatchers.IO) {
        val prompt = "Provide concise Google Maps grounded neighborhood insights for '$restaurantName' located at '$address, $city'. Include nearest landmark distances, parking garages/valet options, public transit options, and typical peak hours."
        queryMapsGroundedConcierge(prompt, "$address, $city")
    }
}
