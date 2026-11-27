package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.ConfirmationNumber
import androidx.compose.material.icons.filled.QrCode
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.TabRowDefaults
import androidx.compose.material3.TabRowDefaults.tabIndicatorOffset
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.BookingEntity
import com.example.ui.components.QrCodeComposable
import com.example.ui.theme.DarkCardBorder
import com.example.ui.theme.DarkSurface
import com.example.ui.theme.GoldOnPrimary
import com.example.ui.theme.GoldPrimary
import com.example.ui.theme.VegGreen
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

@Composable
fun MyBookingsScreen(
    bookings: List<BookingEntity>,
    onCancelBooking: (String) -> Unit,
    onRescheduleBooking: (String, String, String, Int) -> Unit
) {
    var selectedTabIndex by remember { mutableStateOf(0) }
    val tabs = listOf("Upcoming", "Completed", "Cancelled")
    var activeQrDialogBooking by remember { mutableStateOf<BookingEntity?>(null) }
    var activeRescheduleBooking by remember { mutableStateOf<BookingEntity?>(null) }

    val filteredBookings = when (selectedTabIndex) {
        0 -> bookings.filter { it.status == "UPCOMING" }
        1 -> bookings.filter { it.status == "COMPLETED" }
        else -> bookings.filter { it.status == "CANCELLED" }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        // Tab Row
        TabRow(
            selectedTabIndex = selectedTabIndex,
            containerColor = MaterialTheme.colorScheme.surface,
            indicator = { tabPositions ->
                TabRowDefaults.SecondaryIndicator(
                    Modifier.tabIndicatorOffset(tabPositions[selectedTabIndex]),
                    color = GoldPrimary
                )
            }
        ) {
            tabs.forEachIndexed { index, title ->
                Tab(
                    selected = selectedTabIndex == index,
                    onClick = { selectedTabIndex = index },
                    text = {
                        Text(
                            text = title,
                            fontSize = 14.sp,
                            fontWeight = if (selectedTabIndex == index) FontWeight.Bold else FontWeight.Normal,
                            color = if (selectedTabIndex == index) GoldPrimary else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                )
            }
        }

        if (filteredBookings.isEmpty()) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        imageVector = Icons.Default.ConfirmationNumber,
                        contentDescription = "No Bookings",
                        tint = GoldPrimary,
                        modifier = Modifier.height(48.dp)
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = "No ${tabs[selectedTabIndex]} Bookings Found",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                items(filteredBookings) { booking ->
                    Card(
                        shape = RoundedCornerShape(16.dp),
                        colors = CardDefaults.cardColors(containerColor = DarkSurface),
                        modifier = Modifier
                            .fillMaxWidth()
                            .border(1.dp, DarkCardBorder, RoundedCornerShape(16.dp))
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = booking.restaurantName,
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onSurface
                                )

                                Surface(
                                    color = when (booking.status) {
                                        "UPCOMING" -> GoldPrimary
                                        "COMPLETED" -> VegGreen
                                        else -> MaterialTheme.colorScheme.error
                                    },
                                    shape = RoundedCornerShape(12.dp)
                                ) {
                                    Text(
                                        text = booking.status,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.height(6.dp))

                            Text(
                                text = "Code: ${booking.bookingCode} • ${booking.guestCount} Guests",
                                fontSize = 13.sp,
                                color = GoldPrimary,
                                fontWeight = FontWeight.Bold
                            )

                            Text(
                                text = "Date: ${booking.bookingDate} @ ${booking.bookingTimeSlot}",
                                fontSize = 13.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )

                            Text(
                                text = "Seating: ${booking.seatingPref} (${booking.occasion})",
                                fontSize = 12.sp,
                                color = Color.Gray
                            )

                            Spacer(modifier = Modifier.height(12.dp))

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .clickable { activeQrDialogBooking = booking }
                                        .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(8.dp))
                                        .padding(horizontal = 10.dp, vertical = 6.dp)
                                ) {
                                    Icon(imageVector = Icons.Default.QrCode, contentDescription = "View QR", tint = GoldPrimary, modifier = Modifier.height(16.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("View QR Pass", fontSize = 12.sp, color = GoldPrimary, fontWeight = FontWeight.Bold)
                                }

                                if (booking.status == "UPCOMING") {
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedButton(
                                            onClick = { activeRescheduleBooking = booking },
                                            shape = RoundedCornerShape(12.dp),
                                            modifier = Modifier.testTag("btn_reschedule_${booking.id}")
                                        ) {
                                            Text("Reschedule", fontSize = 11.sp, color = GoldPrimary)
                                        }
                                        OutlinedButton(
                                            onClick = { onCancelBooking(booking.id) },
                                            shape = RoundedCornerShape(12.dp),
                                            modifier = Modifier.testTag("btn_cancel_${booking.id}")
                                        ) {
                                            Text("Cancel", fontSize = 11.sp, color = MaterialTheme.colorScheme.error)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    activeQrDialogBooking?.let { booking ->
        AlertDialog(
            onDismissRequest = { activeQrDialogBooking = null },
            containerColor = DarkSurface,
            title = {
                Text(
                    text = "VIP Reservation Pass ${booking.bookingCode}",
                    fontWeight = FontWeight.Bold,
                    color = GoldPrimary
                )
            },
            text = {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    QrCodeComposable(
                        payload = booking.qrCodePayload,
                        modifier = Modifier.testTag("qr_pass_code")
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = booking.restaurantName,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                    Text(
                        text = "${booking.guestCount} Guests • ${booking.bookingDate} @ ${booking.bookingTimeSlot}",
                        fontSize = 12.sp,
                        color = Color.LightGray
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = { activeQrDialogBooking = null },
                    colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = GoldOnPrimary)
                ) {
                    Text("Close")
                }
            }
        )
    }

    activeRescheduleBooking?.let { booking ->
        val dateOptions = remember {
            val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            (0..3).map { offset ->
                Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, offset) }.let { fmt.format(it.time) }
            }
        }
        val slotOptions = listOf("06:30 PM", "07:30 PM", "08:30 PM", "09:00 PM")
        var selectedDate by remember(booking.id) { mutableStateOf(dateOptions.first()) }
        var selectedSlot by remember(booking.id) { mutableStateOf(booking.bookingTimeSlot) }
        var selectedGuests by remember(booking.id) { mutableStateOf(booking.guestCount) }

        AlertDialog(
            onDismissRequest = { activeRescheduleBooking = null },
            containerColor = DarkSurface,
            title = {
                Text("Reschedule ${booking.bookingCode}", color = GoldPrimary, fontWeight = FontWeight.Bold)
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Select Date", fontSize = 12.sp, color = Color.LightGray)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        dateOptions.take(2).forEach { dt ->
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = if (selectedDate == dt) GoldPrimary else MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable { selectedDate = dt }
                            ) {
                                Text(
                                    text = dt,
                                    fontSize = 11.sp,
                                    color = if (selectedDate == dt) GoldOnPrimary else Color.White,
                                    modifier = Modifier.padding(8.dp)
                                )
                            }
                        }
                    }
                    Text("Select Time Slot", fontSize = 12.sp, color = Color.LightGray)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        slotOptions.take(3).forEach { slot ->
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = if (selectedSlot == slot) GoldPrimary else MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable { selectedSlot = slot }
                            ) {
                                Text(
                                    text = slot,
                                    fontSize = 11.sp,
                                    color = if (selectedSlot == slot) GoldOnPrimary else Color.White,
                                    modifier = Modifier.padding(8.dp)
                                )
                            }
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Guests: $selectedGuests", color = Color.White, fontSize = 13.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = { if (selectedGuests > 1) selectedGuests-- }) { Text("-") }
                            OutlinedButton(onClick = { selectedGuests++ }) { Text("+") }
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        onRescheduleBooking(booking.id, selectedDate, selectedSlot, selectedGuests)
                        activeRescheduleBooking = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = GoldOnPrimary)
                ) {
                    Text("Save Changes")
                }
            },
            dismissButton = {
                TextButton(onClick = { activeRescheduleBooking = null }) {
                    Text("Cancel", color = Color.LightGray)
                }
            }
        )
    }
}
