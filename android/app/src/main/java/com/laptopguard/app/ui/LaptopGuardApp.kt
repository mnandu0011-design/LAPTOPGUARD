package com.laptopguard.app.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController

private data class Tab(val route: String, val label: String, val icon: ImageVector)

private val tabs = listOf(
    Tab("devices", "Laptops", Icons.Filled.Home),
    Tab("map", "Map", Icons.Filled.Place),
    Tab("detector", "Detector", Icons.Filled.Search),
    Tab("settings", "Settings", Icons.Filled.Settings),
)

private fun NavHostController.goTab(route: String) = navigate(route) {
    popUpTo(graph.findStartDestination().id) { saveState = true }
    launchSingleTop = true
    restoreState = true
}

@Composable
fun LaptopGuardApp() {
    val vm: AppViewModel = viewModel()
    val user by vm.user.collectAsState()
    if (user == null) LoginScreen(vm) else MainNav(vm)
}

@Composable
private fun MainNav(vm: AppViewModel) {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route
    LaunchedEffect(Unit) { vm.refreshAll() }

    Scaffold(
        bottomBar = {
            if (route in tabs.map { it.route }) {
                NavigationBar {
                    tabs.forEach { t ->
                        NavigationBarItem(
                            selected = route == t.route,
                            onClick = { nav.goTab(t.route) },
                            icon = { Icon(t.icon, contentDescription = t.label) },
                            label = { Text(t.label) },
                        )
                    }
                }
            }
        },
    ) { padding ->
        NavHost(nav, startDestination = "devices", modifier = Modifier.padding(padding)) {
            composable("devices") { DeviceListScreen(vm, onOpen = { nav.navigate("detail/${android.net.Uri.encode(it)}") }) }
            composable("map") { MapScreen(vm, onOpenDetail = { nav.navigate("detail/${android.net.Uri.encode(it)}") }) }
            composable("detector") { DetectorScreen(vm) }
            composable("settings") { SettingsScreen(vm) }
            composable("detail/{id}") { be ->
                val id = be.arguments?.getString("id").orEmpty()
                DeviceDetailScreen(vm, id, onBack = { nav.popBackStack() }, onShowMap = {
                    vm.selectDevice(id)
                    nav.goTab("map")
                })
            }
        }
    }
}
