package com.example

import android.content.Context
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performTextReplacement
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.example.data.local.DineReserveDatabase
import com.example.data.model.BookingEntity
import com.example.data.model.ReviewEntity
import com.example.data.model.WalletTransactionEntity
import com.example.data.repository.DineReserveRepository
import com.example.ui.screens.MyBookingsScreen
import com.example.ui.screens.WalletScreen
import com.example.ui.theme.DineReserveTheme
import com.example.ui.viewmodel.DineReserveViewModel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class DineReserveFeatureTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    private lateinit var database: DineReserveDatabase
    private lateinit var repository: DineReserveRepository

    @Before
    fun setup() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        database = Room.inMemoryDatabaseBuilder(context, DineReserveDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        repository = DineReserveRepository(
            restaurantDao = database.restaurantDao(),
            menuItemDao = database.menuItemDao(),
            bookingDao = database.bookingDao(),
            offerDao = database.offerDao(),
            walletDao = database.walletDao(),
            reviewDao = database.reviewDao(),
            favoriteDao = database.favoriteDao(),
            notificationDao = database.notificationDao(),
            waitlistDao = database.waitlistDao(),
            diningSessionDao = database.diningSessionDao(),
            diningOrderDao = database.diningOrderDao(),
            serviceRequestDao = database.serviceRequestDao(),
            staffTaskDao = database.staffTaskDao(),
            digitalMenuDao = database.digitalMenuDao(),
            crmDao = database.crmDao(),
            corporateDao = database.corporateDao()
        )
    }

    @After
    fun teardown() {
        database.close()
    }

    @Test
    fun repository_seedsData_andSyncsStaffTaskToServiceRequest() = runBlocking {
        repository.seedInitialDataIfEmpty()

        val req = repository.requestService(
            sessionId = "ds_active",
            tableNumber = "Table 14",
            requestType = "WATER",
            note = "Sparkling please"
        )
        val tasks = repository.allStaffTasks.first()
        val createdTask = tasks.first { it.serviceRequestId == req.id }

        repository.updateStaffTaskStatus(createdTask.id, "COMPLETED")

        val updatedRequests = repository.getServiceRequestsForSession("ds_active").first()
        val updatedReq = updatedRequests.first { it.id == req.id }
        assertEquals("COMPLETED", updatedReq.status)
    }

    @Test
    fun acceptWaitlistOffer_usesRealRestaurantAndWaitlistDetails() = runBlocking {
        repository.seedInitialDataIfEmpty()
        val restaurants = repository.allRestaurants.first()
        val targetRest = restaurants.first { it.id == "rest_2" }

        val entry = com.example.data.model.WaitlistEntity(
            id = "wl_custom_2",
            restaurantId = targetRest.id,
            restaurantName = targetRest.name,
            userId = "usr_1",
            userName = "Alex",
            guestCount = 4,
            requestedDate = "2026-12-01",
            requestedTime = "09:00 PM",
            status = "NOTIFIED",
            seatingPreference = "Outdoor Patio",
            specialNotes = "Corner booth"
        )
        repository.joinWaitlist(entry)

        val booking = repository.acceptWaitlistOffer("wl_custom_2")
        assertEquals("rest_2", booking.restaurantId)
        assertEquals(targetRest.name, booking.restaurantName)
        assertEquals(4, booking.guestCount)
        assertEquals("Outdoor Patio", booking.seatingPref)
        assertEquals("Corner booth", booking.specialRequests)
        assertEquals(targetRest.avgCostForTwo * 2.0, booking.totalEstimatedBill, 0.01)
    }

    @Test
    fun reviewDao_ordersNewestReviewFirstByCreatedTimestamp() = runBlocking {
        database.reviewDao().insertReviews(
            listOf(
                ReviewEntity("r_old", "rest_1", "Alice", "", 4.0f, 4f, 4f, 4f, 4f, "Older", "", "1 week ago", createdAtTimestamp = 1000L),
                ReviewEntity("r_new", "rest_1", "Bob", "", 5.0f, 5f, 5f, 5f, 5f, "Newer", "", "Just Now", createdAtTimestamp = 2000L)
            )
        )
        val reviews = repository.getReviewsForRestaurant("rest_1").first()
        assertEquals("r_new", reviews.first().id)
    }

    @Test
    fun viewModel_scalesBillByGuestCount_andNormalizesBlankCategoryTag() = runBlocking {
        repository.seedInitialDataIfEmpty()
        val vm = DineReserveViewModel(repository)
        val rest = repository.allRestaurants.first().first { it.id == "rest_1" } // avgCostForTwo = 120, maxDiscount = 50

        vm.startBooking(rest)
        vm.updateBookingDraft(guests = 4)
        vm.confirmBooking()

        // Allow coroutine in confirmBooking to persist
        var bookings = repository.allBookings.first()
        var tries = 0
        while (bookings.none { it.restaurantId == "rest_1" && it.guestCount == 4 } && tries < 20) {
            kotlinx.coroutines.delay(50)
            bookings = repository.allBookings.first()
            tries++
        }
        val created = bookings.firstOrNull { it.guestCount == 4 && it.restaurantId == "rest_1" }
        assertTrue(created != null)
        // 4 guests = 2x avgCostForTwo (240.0), 50% discount => 120.0 net
        assertEquals(120.0, created!!.discountAmount, 0.01)
        assertEquals(120.0, created.totalEstimatedBill, 0.01)

        vm.setCategoryTag("Italian")
        assertEquals("Italian", vm.selectedCategoryTag.value)
        vm.setCategoryTag("")
        assertEquals(null, vm.selectedCategoryTag.value)
    }

    @Test
    fun walletScreen_validatesPositiveAmount_andTogglesAllergyCount() {
        var addedAmount: Double? = null
        val txs = listOf(
            WalletTransactionEntity("t1", "Credit", 100.0, "CREDIT", "Today"),
            WalletTransactionEntity("t2", "Cashback", 20.0, "CASHBACK", "Today"),
            WalletTransactionEntity("t3", "Dinner Pay", 30.0, "DEBIT", "Today")
        )

        composeTestRule.setContent {
            DineReserveTheme {
                WalletScreen(
                    transactions = txs,
                    rewardPoints = 400,
                    onAddFunds = { addedAmount = it }
                )
            }
        }
        composeTestRule.waitForIdle()

        // Net balance: 100 + 20 - 30 = 90.00; Cashback = 20.00
        composeTestRule.onNodeWithText("$90.00").assertIsDisplayed()
        composeTestRule.onNodeWithText("Cashback Earned: $20.00").assertIsDisplayed()

        // Test positive amount validation at index 0 before scrolling down
        composeTestRule.onNodeWithText("Add Funds").performClick()
        composeTestRule.onNodeWithTag("input_wallet_amount").performTextReplacement("-10")
        composeTestRule.onNodeWithTag("btn_confirm_add_funds").performClick()
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithTag("wallet_amount_error").assertIsDisplayed()
        assertEquals(null, addedAmount)

        // Scroll to Health & Allergy card (index 2)
        composeTestRule.onNodeWithTag("wallet_scroll_list").performScrollToIndex(2)
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText("2 active allergen filters configured for your profile.").performScrollTo().assertIsDisplayed()
        composeTestRule.onNodeWithTag("chip_allergy_gluten").performScrollTo().performClick()
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText("3 active allergen filters configured for your profile.").performScrollTo().assertIsDisplayed()

        // Scroll to DEBIT transaction item (index 6: Balance(0), Referral(1), Allergy(2), Header(3), t1(4), t2(5), t3(6))
        composeTestRule.onNodeWithTag("wallet_scroll_list").performScrollToIndex(6)
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText("-$30.00").assertIsDisplayed()
    }

    @Test
    fun myBookingsScreen_opensQrPassModal_andRescheduleDialog() {
        var rescheduled = false
        val booking = BookingEntity(
            id = "b_test_1",
            bookingCode = "#DR-5555",
            restaurantId = "rest_1",
            restaurantName = "Aura Fine Dining & Lounge",
            restaurantAddress = "120 Wall St",
            guestCount = 2,
            bookingDate = "2026-12-01",
            bookingTimeSlot = "07:30 PM",
            occasion = "Anniversary",
            seatingPref = "Rooftop",
            specialRequests = "",
            offerTitle = "50% OFF",
            discountAmount = 60.0,
            totalEstimatedBill = 60.0,
            status = "UPCOMING",
            qrCodePayload = "DINERESERVE-B5555"
        )

        composeTestRule.setContent {
            DineReserveTheme {
                MyBookingsScreen(
                    bookings = listOf(booking),
                    onCancelBooking = {},
                    onRescheduleBooking = { _, _, _, _ -> rescheduled = true }
                )
            }
        }
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithText("View QR Pass").performClick()
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithTag("qr_pass_code").assertIsDisplayed()
        composeTestRule.onNodeWithText("Close").performClick()
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithTag("btn_reschedule_b_test_1").performClick()
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText("Save Changes").performClick()
        composeTestRule.waitForIdle()
        assertTrue(rescheduled)
    }
}
