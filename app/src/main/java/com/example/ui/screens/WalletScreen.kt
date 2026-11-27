package com.example.ui.screens

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CardGiftcard
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.WalletTransactionEntity
import com.example.ui.theme.DarkCardBorder
import com.example.ui.theme.DarkSurface
import com.example.ui.theme.GoldOnPrimary
import com.example.ui.theme.GoldPrimary
import com.example.ui.theme.VegGreen
import java.util.Locale

@Composable
fun WalletScreen(
    transactions: List<WalletTransactionEntity>,
    rewardPoints: Int,
    onAddFunds: (Double) -> Unit
) {
    val context = LocalContext.current
    var showAddFundsInput by remember { mutableStateOf(false) }
    var fundAmountText by remember { mutableStateOf("50") }
    var fundError by remember { mutableStateOf<String?>(null) }

    val totalBalance = transactions.sumOf { if (it.type == "DEBIT") -it.amount else it.amount }
    val cashbackEarned = transactions.filter { it.type == "CASHBACK" }.sumOf { it.amount }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(horizontal = 16.dp)
            .testTag("wallet_scroll_list"),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 16.dp)
    ) {
        item {
            // Balance Card
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = DarkSurface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, GoldPrimary, RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(20.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("DINEWALLET BALANCE", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = GoldPrimary)
                            Text(
                                text = "$${String.format(Locale.US, "%.2f", totalBalance)}",
                                fontSize = 28.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }

                        Button(
                            onClick = {
                                fundError = null
                                showAddFundsInput = !showAddFundsInput
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(imageVector = Icons.Default.Add, contentDescription = "Add", tint = GoldOnPrimary)
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Add Funds", color = GoldOnPrimary, fontWeight = FontWeight.Bold)
                        }
                    }

                    if (showAddFundsInput) {
                        Spacer(modifier = Modifier.height(12.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = fundAmountText,
                                onValueChange = {
                                    fundAmountText = it
                                    fundError = null
                                },
                                label = { Text("Amount ($)") },
                                isError = fundError != null,
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = GoldPrimary,
                                    unfocusedBorderColor = DarkCardBorder,
                                    focusedContainerColor = DarkSurface,
                                    unfocusedContainerColor = DarkSurface
                                ),
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("input_wallet_amount")
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Button(
                                onClick = {
                                    val amt = fundAmountText.toDoubleOrNull()
                                    if (amt == null || amt <= 0.0) {
                                        fundError = "Enter an amount greater than $0.00"
                                    } else {
                                        onAddFunds(amt)
                                        fundError = null
                                        showAddFundsInput = false
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary),
                                modifier = Modifier.testTag("btn_confirm_add_funds")
                            ) {
                                Text("Confirm", color = GoldOnPrimary)
                            }
                        }
                        fundError?.let { errorMsg ->
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = errorMsg,
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.error,
                                modifier = Modifier.testTag("wallet_amount_error")
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("Reward Points: $rewardPoints pts", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            text = "Cashback Earned: $${String.format(Locale.US, "%.2f", cashbackEarned)}",
                            fontSize = 12.sp,
                            color = VegGreen,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }

        item {
            // Referral Card
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(imageVector = Icons.Default.CardGiftcard, contentDescription = "Referral", tint = GoldPrimary, modifier = Modifier.height(28.dp))
                    Spacer(modifier = Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Refer Friends & Earn $25", fontSize = 14.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                        Text("Your Code: INVITE250", fontSize = 12.sp, color = GoldPrimary, fontWeight = FontWeight.Bold)
                    }
                    IconButton(
                        onClick = {
                            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, "Join me on DineReserve and get $25 dining credit with code INVITE250!")
                            }
                            runCatching {
                                context.startActivity(Intent.createChooser(shareIntent, "Share Referral Code"))
                            }
                        },
                        modifier = Modifier.testTag("btn_share_referral")
                    ) {
                        Icon(imageVector = Icons.Default.Share, contentDescription = "Share Referral Code", tint = MaterialTheme.colorScheme.onSurface)
                    }
                }
            }
        }

        item {
            // Health Preferences & Allergy Protection Section
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = DarkSurface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, DarkCardBorder, RoundedCornerShape(14.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("HEALTH & ALLERGY PREFERENCES", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = GoldPrimary)
                        Surface(
                            color = Color(0xFF10B981).copy(alpha = 0.2f),
                            shape = RoundedCornerShape(4.dp)
                        ) {
                            Text("Active Engine", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color(0xFF10B981), modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                    Text("Selected allergies trigger real-time dish safety alerts at checkout.", fontSize = 11.sp, color = Color.Gray)

                    Spacer(modifier = Modifier.height(10.dp))

                    var peanutsChecked by remember { mutableStateOf(true) }
                    var shellfishChecked by remember { mutableStateOf(true) }
                    var glutenChecked by remember { mutableStateOf(false) }
                    var dairyChecked by remember { mutableStateOf(false) }
                    val activeAllergyCount = listOf(peanutsChecked, shellfishChecked, glutenChecked, dairyChecked).count { it }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (peanutsChecked) Color(0xFFEF4444).copy(alpha = 0.2f) else DarkSurface,
                            border = androidx.compose.foundation.BorderStroke(1.dp, if (peanutsChecked) Color(0xFFEF4444) else DarkCardBorder),
                            modifier = Modifier
                                .weight(1f)
                                .padding(vertical = 4.dp)
                                .clickable { peanutsChecked = !peanutsChecked }
                                .testTag("chip_allergy_peanuts")
                        ) {
                            Row(
                                modifier = Modifier
                                    .padding(8.dp)
                                    .fillMaxWidth(),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("🥜 Peanuts", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = if (peanutsChecked) Color(0xFFEF4444) else Color.White)
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (shellfishChecked) Color(0xFFEF4444).copy(alpha = 0.2f) else DarkSurface,
                            border = androidx.compose.foundation.BorderStroke(1.dp, if (shellfishChecked) Color(0xFFEF4444) else DarkCardBorder),
                            modifier = Modifier
                                .weight(1f)
                                .padding(vertical = 4.dp)
                                .clickable { shellfishChecked = !shellfishChecked }
                                .testTag("chip_allergy_shellfish")
                        ) {
                            Row(
                                modifier = Modifier
                                    .padding(8.dp)
                                    .fillMaxWidth(),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("🦐 Shellfish", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = if (shellfishChecked) Color(0xFFEF4444) else Color.White)
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (glutenChecked) Color(0xFFEF4444).copy(alpha = 0.2f) else DarkSurface,
                            border = androidx.compose.foundation.BorderStroke(1.dp, if (glutenChecked) Color(0xFFEF4444) else DarkCardBorder),
                            modifier = Modifier
                                .weight(1f)
                                .padding(vertical = 4.dp)
                                .clickable { glutenChecked = !glutenChecked }
                                .testTag("chip_allergy_gluten")
                        ) {
                            Row(
                                modifier = Modifier
                                    .padding(8.dp)
                                    .fillMaxWidth(),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("🌾 Gluten", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = if (glutenChecked) Color(0xFFEF4444) else Color.White)
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (dairyChecked) Color(0xFFEF4444).copy(alpha = 0.2f) else DarkSurface,
                            border = androidx.compose.foundation.BorderStroke(1.dp, if (dairyChecked) Color(0xFFEF4444) else DarkCardBorder),
                            modifier = Modifier
                                .weight(1f)
                                .padding(vertical = 4.dp)
                                .clickable { dairyChecked = !dairyChecked }
                                .testTag("chip_allergy_dairy")
                        ) {
                            Row(
                                modifier = Modifier
                                    .padding(8.dp)
                                    .fillMaxWidth(),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("🥛 Dairy", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = if (dairyChecked) Color(0xFFEF4444) else Color.White)
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    // ALLERGY WARNING BANNER
                    Surface(
                        color = Color(0xFFEF4444).copy(alpha = 0.15f),
                        shape = RoundedCornerShape(8.dp),
                        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFEF4444).copy(alpha = 0.5f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(modifier = Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text("🛡️", fontSize = 16.sp)
                            Spacer(modifier = Modifier.width(8.dp))
                            Column {
                                Text("Allergy Protection Active", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color(0xFFEF4444))
                                Text("$activeAllergyCount active allergen filters configured for your profile.", fontSize = 10.sp, color = Color.White)
                            }
                        }
                    }
                }
            }
        }

        item {
            Text(
                "TRANSACTION HISTORY",
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = GoldPrimary,
                modifier = Modifier.padding(top = 8.dp)
            )
        }

        items(transactions, key = { it.id }) { tx ->
            val isDebit = tx.type == "DEBIT"
            Card(
                shape = RoundedCornerShape(12.dp),
                colors = CardDefaults.cardColors(containerColor = DarkSurface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, DarkCardBorder, RoundedCornerShape(12.dp))
            ) {
                Row(
                    modifier = Modifier
                        .padding(14.dp)
                        .fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(tx.title, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                        Text(tx.dateString, fontSize = 11.sp, color = Color.Gray)
                    }

                    Text(
                        text = "${if (isDebit) "-" else "+"}$${String.format(Locale.US, "%.2f", tx.amount)}",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (isDebit) MaterialTheme.colorScheme.error else VegGreen
                    )
                }
            }
        }
    }
}
